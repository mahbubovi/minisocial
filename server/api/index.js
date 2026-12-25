import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const { Schema, model, models } = mongoose;
const ref = { type: Schema.Types.ObjectId, ref: 'User', required: true };
const User = models.User || model('User', new Schema({
  username: { type: String, unique: true, required: true, lowercase: true, match: /^[a-z0-9_]{3,20}$/ },
  hash: { type: String, select: false }, bio: { type: String, maxlength: 160, default: '' }
}, { timestamps: true }));
const Post = models.Post || model('Post', new Schema({
  author: ref, text: { type: String, required: true, trim: true, maxlength: 500 }, likes: [Schema.Types.ObjectId]
}, { timestamps: true }));
const Comment = models.Comment || model('Comment', new Schema({
  post: { type: Schema.Types.ObjectId, required: true, index: true }, author: ref,
  text: { type: String, required: true, trim: true, maxlength: 300 }
}, { timestamps: true }));
const followSchema = new Schema({ follower: ref, following: ref });
followSchema.index({ follower: 1, following: 1 }, { unique: true });
const Follow = models.Follow || model('Follow', followSchema);

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL }), express.json({ limit: '10kb' }));
app.use(async (req, res, next) => { await mongoose.connect(process.env.MONGODB_URI); next(); });
const fail = (res, code, error) => res.status(code).json({ error });

app.post('/api/auth/:mode', async (req, res) => {
  const username = String(req.body.username || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  if (password.length < 8) return fail(res, 400, 'Password needs 8+ characters.');
  let user = await User.findOne({ username }).select('+hash');
  if (req.params.mode === 'register') {
    if (user) return fail(res, 409, 'That username is taken.');
    user = await User.create({ username, hash: await bcrypt.hash(password, 12) });
  } else if (!user || !(await bcrypt.compare(password, user.hash))) {
    return fail(res, 401, 'Wrong username or password.');
  }
  res.json({ username, token: jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '1d' }) });
});

app.use((req, res, next) => {
  try { req.me = jwt.verify((req.headers.authorization || '').slice(7), process.env.JWT_SECRET).id; next(); }
  catch { fail(res, 401, 'Log in again.'); }
});

async function feed(filter, me) {
  const posts = await Post.find(filter).sort({ createdAt: -1 }).limit(50).populate('author', 'username').lean();
  const comments = await Comment.find({ post: { $in: posts.map(p => p._id) } }).sort({ createdAt: 1 }).populate('author', 'username').lean();
  return posts.map(({ likes, ...p }) => ({
    ...p, likes: likes.length, liked: likes.some(id => String(id) === me), mine: String(p.author._id) === me,
    comments: comments.filter(c => String(c.post) === String(p._id))
  }));
}

app.get('/api/posts', async (req, res) => {
  let filter = {};
  if (req.query.tab === 'following') {
    const rows = await Follow.find({ follower: req.me });
    filter = { author: { $in: [req.me, ...rows.map(r => r.following)] } };
  }
  res.json(await feed(filter, req.me));
});
app.post('/api/posts', async (req, res) => {
  await Post.create({ author: req.me, text: String(req.body.text || '') });
  res.json({ ok: true });
});
app.delete('/api/posts/:id', async (req, res) => {
  const post = await Post.findOneAndDelete({ _id: req.params.id, author: req.me });
  if (!post) return fail(res, 404, 'Post not found.');
  await Comment.deleteMany({ post: post._id });
  res.json({ ok: true });
});
app.put('/api/posts/:id/like', async (req, res) => {
  const op = req.body.on ? '$addToSet' : '$pull';
  await Post.updateOne({ _id: req.params.id }, { [op]: { likes: req.me } });
  res.json({ ok: true });
});
app.post('/api/posts/:id/comments', async (req, res) => {
  if (!(await Post.exists({ _id: req.params.id }))) return fail(res, 404, 'Post not found.');
  await Comment.create({ post: req.params.id, author: req.me, text: String(req.body.text || '') });
  res.json({ ok: true });
});

app.get('/api/users/:username', async (req, res) => {
  const user = await User.findOne({ username: String(req.params.username).toLowerCase() }).lean();
  if (!user) return fail(res, 404, 'User not found.');
  const [followers, following, followed, posts] = await Promise.all([
    Follow.countDocuments({ following: user._id }), Follow.countDocuments({ follower: user._id }),
    Follow.exists({ follower: req.me, following: user._id }), feed({ author: user._id }, req.me)
  ]);
  res.json({ username: user.username, bio: user.bio, followers, following, followed: !!followed, me: String(user._id) === req.me, posts });
});
app.put('/api/users/:username/follow', async (req, res) => {
  const user = await User.findOne({ username: String(req.params.username) });
  if (!user || user.id === req.me) return fail(res, 400, 'Cannot follow that user.');
  const pair = { follower: req.me, following: user._id };
  if (req.body.on) await Follow.updateOne(pair, pair, { upsert: true });
  else await Follow.deleteOne(pair);
  res.json({ ok: true });
});
app.put('/api/me', async (req, res) => {
  await User.updateOne({ _id: req.me }, { bio: String(req.body.bio || '') }, { runValidators: true });
  res.json({ ok: true });
});

app.use((err, req, res, next) => {
  console.error(err);
  const bad = ['ValidationError', 'CastError'].includes(err.name);
  fail(res, bad ? 400 : 500, bad ? 'Check your input. Usernames use 3–20 letters, numbers or _.' : 'Server error. Try again.');
});
export default app;
