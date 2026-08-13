const authService = require("../services/authService");
const catchAsync = require("../utils/catchAsync");

const register = catchAsync(async (req, res) => {
  const { username, email, password } = req.body;
  const result = await authService.registerUser({ username, email, password });
  res.status(201).json({
    status: "success",
    data: result,
  });
});

const login = catchAsync(async (req, res) => {
  const { email, password } = req.body;
  const result = await authService.loginUser({ email, password });
  res.status(200).json({
    status: "success",
    data: result,
  });
});

const getMe = catchAsync(async (req, res) => {
  res.status(200).json({
    status: "success",
    data: {
      user: {
        id: req.user._id,
        username: req.user.username,
        email: req.user.email,
        role: req.user.role,
        createdAt: req.user.createdAt,
      },
    },
  });
});

module.exports = {
  register,
  login,
  getMe,
};
