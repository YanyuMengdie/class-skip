import { modelHandler } from '../../server/productionApi.js';
import { requestReadingModel } from '../../server/readingModels.js';
export default modelHandler({ key: 'AI_GATEWAY_API_KEY', maxBytes: 48 * 1024 * 1024, request: requestReadingModel });
