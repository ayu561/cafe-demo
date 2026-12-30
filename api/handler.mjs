import {handlerFor} from '../cloud.mjs';
import {designDefaults} from '../public/design.js';
import config from '../cafe.json' with {type:'json'};
import catalog from '../catalog.json' with {type:'json'};

export default handlerFor(designDefaults(config),catalog,async env=>{
  const {createClient}=await import('@libsql/client/web');
  return createClient({url:env.TURSO_DATABASE_URL,authToken:env.TURSO_AUTH_TOKEN});
});
