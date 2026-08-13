const jwt = require("jsonwebtoken");
const User = require("../models/user");
const AppError = require("../utils/AppError");

function generateToken(userId) {
  const secret = process.env.JWT_SECRET || "default_jwt_secret";
  const expiresIn = process.env.JWT_EXPIRES_IN || "24h";
  return jwt.sign({ id: userId }, secret, { expiresIn });
}

function verifyToken(token) {
  const secret = process.env.JWT_SECRET || "default_jwt_secret";
  return jwt.verify(token, secret);
}

async function registerUser({ username, email, password }) {
  const existingUser = await User.findOne({
    $or: [{ email: email.toLowerCase() }, { username }],
  });

  if (existingUser) {
    if (existingUser.email === email.toLowerCase()) {
      throw new AppError("Email is already registered", 400);
    }
    throw new AppError("Username is already taken", 400);
  }

  const user = await User.create({
    username,
    email,
    password,
  });

  const token = generateToken(user._id);

  return {
    user: {
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
    token,
  };
}

async function loginUser({ email, password }) {
  if (!email || !password) {
    throw new AppError("Please provide email and password", 400);
  }

  const user = await User.findOne({ email: email.toLowerCase() }).select("+password");

  if (!user || !(await user.comparePassword(password))) {
    throw new AppError("Invalid email or password", 401);
  }

  const token = generateToken(user._id);

  return {
    user: {
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
    token,
  };
}

module.exports = {
  generateToken,
  verifyToken,
  registerUser,
  loginUser,
};
