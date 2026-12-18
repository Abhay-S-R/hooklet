const express = require('express');
const endpointsController = require('../controllers/endpoints.controller');
const validate = require('../middleware/validate');
const { endpointIdSchema, endpointNameSchema } = require('../schemas/endpoint.schema');

const router = express.Router();

router.get('/', endpointsController.list);
router.post('/', validate({ body: endpointNameSchema }), endpointsController.create);
router.get('/:id', validate({ params: endpointIdSchema }), endpointsController.get);
router.patch(
  '/:id',
  validate({ params: endpointIdSchema, body: endpointNameSchema }),
  endpointsController.rename,
);
router.delete('/:id', validate({ params: endpointIdSchema }), endpointsController.remove);

module.exports = router;
