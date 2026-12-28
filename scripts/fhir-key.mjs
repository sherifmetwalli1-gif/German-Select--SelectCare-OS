// Makes the key pair with which this app signs in to OpenEMR or another FHIR server.
//   node scripts/fhir-key.mjs
// The first line is secret and belongs only in the settings of the server. The second is given to the other system.
import { generateKeyPairSync, randomUUID } from 'node:crypto'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 3072 }), kid = randomUUID(), more = { kid, alg: 'RS384', use: 'sig' }
console.log(`SECRET, for the server settings:\nFHIR_PRIVATE_KEY='${JSON.stringify({ ...privateKey.export({ format: 'jwk' }), ...more })}'\n\nPublic, for the other system (JSON Web Key Set):\n${JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), ...more }] })}`)
