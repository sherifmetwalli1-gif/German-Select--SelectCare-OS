// Asks the site every ten minutes to send due reminders and to repeat failed emails.
export default {
  async scheduled(_event, env) {
    for (let i = 0; i < 5; i++) {
      const r = await fetch(new URL('/api/jobs/mail', env.SITE_URL), {
        method: 'POST', redirect: 'manual', headers: { Authorization: 'Bearer ' + env.JOB_SECRET, 'Content-Type': 'application/json' }, body: '{}',
      })
      if (!r.ok) throw new Error('The mail job answered ' + r.status)
      if (!(await r.json()).data.more) return
    }
  },
}
