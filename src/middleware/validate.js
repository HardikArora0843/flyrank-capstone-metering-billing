const { ValidationError } = require('../utils/errors');

function validate(schema, source = 'body') {
  return (req, res, next) => {
    try {
      const dataToValidate = req[source];
      const result = schema.safeParse(dataToValidate);
      if (!result.success) {
        const errorMessages = result.error.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        }));
        throw new ValidationError('Validation failed for request data', errorMessages);
      }
      req[source] = result.data;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { validate };
