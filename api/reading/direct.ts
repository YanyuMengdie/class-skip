import { modelHandler } from '../../server/productionApi.js';
import { personalProviderKey } from '../../server/directReadingProviders.js';
import { directReadingRequest } from '../../server/readingModels.js';

export default modelHandler({ key: personalProviderKey, maxBytes: 48 * 1024 * 1024, request: directReadingRequest });
