import { modelHandler } from '../../server/productionApi.js';
import { personalReadingKey, readingGatewayRequest } from '../../server/readingModels.js';
export default modelHandler({ key: personalReadingKey, maxBytes: 48 * 1024 * 1024, request: readingGatewayRequest });
