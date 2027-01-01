import { Hono } from 'hono'
import { ApiError, ok, onError, requireJson, requireSetup, type Secrets } from '../ehr/http'
import { vault } from '../ehr/vault'
import { purgeEnquiries } from '../ehr/enquiries'
import { syncDue } from '../ehr/openehr'
import { queueReminders, same, work } from './mail'

/** Called every ten minutes from outside (deploy/cron-worker), because Cloudflare Pages has no timer. */
export const mailJob = new Hono<{ Bindings: Secrets }>()
mailJob.onError(onError)

mailJob.post('/jobs/mail', async (c) => {
  c.header('Cache-Control', 'no-store')
  requireSetup(c.env); requireJson(c)
  const secret = c.env.JOB_SECRET, v = await vault(c.env.DATA_KEY)
  if (!secret || secret.length < 32) throw new ApiError(503, 'not_configured', 'This service is not set up yet.')
  if (!(await same(v, c.req.header('Authorization') ?? '', 'Bearer ' + secret))) throw new ApiError(403, 'forbidden', 'Wrong key.')
  const reminders = await queueReminders(c.env, v)
  // Small portions: the free plan allows 50 requests per call. "more" asks the caller to come back at once.
  const mail = await work(c.env, v, 8, true)
  await c.env.DB.batch(purgeEnquiries(c.env.DB))
  // An openEHR server that is down must not hold up the emails.
  return ok(c, { reminders, ...mail, ...(await syncDue(c.env, c.env.SERVER ? 50 : 4)) })
})
