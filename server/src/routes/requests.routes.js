const express = require('express');
const requestsController = require('../controllers/requests.controller');
const validate = require('../middleware/validate');
const {
  requestListParamsSchema,
  requestListQuerySchema,
  requestParamsSchema,
} = require('../schemas/request.schema');

const router = express.Router({ mergeParams: true });

router.get(
  '/',
  validate({ params: requestListParamsSchema, query: requestListQuerySchema }),
  requestsController.list,
);
router.delete(
  '/',
  validate({ params: requestListParamsSchema }),
  requestsController.clear,
);
router.get('/:requestId', validate({ params: requestParamsSchema }), requestsController.detail);
router.delete('/:requestId', validate({ params: requestParamsSchema }), requestsController.remove);

module.exports = router;
