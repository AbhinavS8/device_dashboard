module.exports = (fn) => {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
    // short for err => next(err)
  };
};
