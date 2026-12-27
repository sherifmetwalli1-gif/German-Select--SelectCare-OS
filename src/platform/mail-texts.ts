/**
 * What the emails say. An email can be read by others, so it holds the clinic's name, the time and the private
 * link, and nothing else: no reason for the visit, no doctor, no type of visit, no name of the patient. The subject
 * shows on locked phones and leaves out the clinic too.
 */
export type Lang = 'de' | 'en' | 'ar'
export type BookingKind = 'received' | 'confirmed' | 'moved' | 'cancelled' | 'reminder' | 'video'
export type AccountKind = 'reset' | 'changed' | 'code' | 'confirm' | 'document'
export interface Item { id: string; date: string; time: string; video: boolean; pending: boolean; link: string; join: string }
export interface Content { language: Lang; clinic: string; items?: Item[]; link?: string }

export const langOf = (x: unknown): Lang => (x === 'en' || x === 'ar' ? x : 'de')

/** [subject, first sentence] */
const SAY: Record<BookingKind | AccountKind, Record<Lang, [string, string]>> = {
  received: {
    de: ['Ihre Terminanfrage', 'Ihre Terminanfrage ist bei uns eingegangen. Der Termin gilt erst, wenn wir ihn bestätigen.'],
    en: ['Your appointment request', 'We have received your appointment request. The appointment is only booked once we confirm it.'],
    ar: ['طلب الموعد', 'لقد استلمنا طلب الموعد. لا يصبح الموعد محجوزاً إلا بعد أن نؤكده.'],
  },
  confirmed: {
    de: ['Ihr Termin ist bestätigt', 'Ihr Termin ist bestätigt.'],
    en: ['Your appointment is confirmed', 'Your appointment is confirmed.'],
    ar: ['تم تأكيد موعدك', 'تم تأكيد موعدك.'],
  },
  moved: {
    de: ['Ihr Termin wurde verschoben', 'Ihr Termin wurde verschoben. Die neue Zeit:'],
    en: ['Your appointment was moved', 'Your appointment was moved. The new time:'],
    ar: ['تم نقل موعدك', 'تم نقل موعدك. الوقت الجديد:'],
  },
  cancelled: {
    de: ['Ihr Termin wurde abgesagt', 'Dieser Termin wurde abgesagt:'],
    en: ['Your appointment was cancelled', 'This appointment was cancelled:'],
    ar: ['تم إلغاء موعدك', 'تم إلغاء هذا الموعد:'],
  },
  reminder: {
    de: ['Erinnerung an Ihren Termin', 'Wir erinnern Sie an Ihren Termin.'],
    en: ['Reminder of your appointment', 'This is a reminder of your appointment.'],
    ar: ['تذكير بموعدك', 'نذكرك بموعدك.'],
  },
  video: {
    de: ['Ihr Videotermin beginnt bald', 'Ihr Videotermin beginnt bald. Bitte öffnen Sie einige Minuten vorher den Link.'],
    en: ['Your video appointment starts soon', 'Your video appointment starts soon. Please open the link a few minutes early.'],
    ar: ['موعد الفيديو يبدأ قريباً', 'موعد الفيديو يبدأ قريباً. يرجى فتح الرابط قبل الموعد ببضع دقائق.'],
  },
  reset: {
    de: ['Neues Passwort festlegen', 'Für Ihr Konto wurde ein neues Passwort angefordert. Der Link gilt 30 Minuten und nur einmal. Wenn Sie das nicht waren, müssen Sie nichts tun.'],
    en: ['Set a new password', 'Someone asked for a new password for your account. The link works once and for 30 minutes. If this was not you, you do not need to do anything.'],
    ar: ['تعيين كلمة مرور جديدة', 'تم طلب كلمة مرور جديدة لحسابك. يعمل الرابط مرة واحدة ولمدة 30 دقيقة. إذا لم تطلب ذلك فلا داعي لفعل أي شيء.'],
  },
  changed: {
    de: ['Ihr Passwort wurde geändert', 'Das Passwort Ihres Kontos wurde geändert. Wenn Sie das nicht waren, legen Sie sofort ein neues fest und rufen Sie uns an.'],
    en: ['Your password was changed', 'The password of your account was changed. If this was not you, set a new one at once and call us.'],
    ar: ['تم تغيير كلمة المرور', 'تم تغيير كلمة مرور حسابك. إذا لم تكن أنت من فعل ذلك فعيّن كلمة مرور جديدة فوراً واتصل بنا.'],
  },
  code: {
    de: ['Code für ein neues Passwort', 'Wir haben einen Code ausgegeben, mit dem ein neues Passwort für Ihr Konto festgelegt werden kann. Wenn Sie nicht darum gebeten haben, rufen Sie uns bitte sofort an.'],
    en: ['Code for a new password', 'We gave out a code that can set a new password for your account. If you did not ask for it, please call us at once.'],
    ar: ['رمز لكلمة مرور جديدة', 'لقد أصدرنا رمزاً يمكن به تعيين كلمة مرور جديدة لحسابك. إذا لم تطلبه فيرجى الاتصال بنا فوراً.'],
  },
  confirm: {
    de: ['Bitte bestätigen Sie Ihre E-Mail-Adresse', 'Mit dieser E-Mail-Adresse wurde ein Konto angelegt. Bitte bestätigen Sie, dass sie Ihnen gehört. Wenn Sie kein Konto angelegt haben, müssen Sie nichts tun.'],
    en: ['Please confirm your email address', 'An account was created with this email address. Please confirm that it is yours. If you did not create an account, you do not need to do anything.'],
    ar: ['يرجى تأكيد بريدك الإلكتروني', 'تم إنشاء حساب بهذا البريد الإلكتروني. يرجى تأكيد أنه يخصك. إذا لم تنشئ حساباً فلا داعي لفعل أي شيء.'],
  },
  document: {
    de: ['Neues Dokument in Ihrem Konto', 'In Ihrem Konto liegt ein neues Dokument für Sie. Bitte melden Sie sich an, um es zu lesen.'],
    en: ['New document in your account', 'There is a new document for you in your account. Please sign in to read it.'],
    ar: ['مستند جديد في حسابك', 'يوجد مستند جديد لك في حسابك. يرجى تسجيل الدخول لقراءته.'],
  },
}
const WORDS: Record<Lang, Record<'hello' | 'local' | 'video' | 'pending' | 'see' | 'show' | 'join' | 'secret' | 'off' | 'open' | 'auto', string>> = {
  de: {
    hello: 'Guten Tag,', local: 'Ortszeit der Praxis', video: 'per Video', pending: 'Wir bestätigen Ihnen die neue Zeit noch.', see: 'Termin ansehen, verschieben oder absagen', show: 'Termin ansehen', join: 'Zum Video-Wartezimmer (öffnet am Tag des Termins)',
    secret: 'Der Link ist nur für Sie. Wer ihn hat, kann den Termin sehen und absagen.', off: 'Erinnerungen können Sie über den Link abschalten.', open: 'Link öffnen', auto: 'Diese E-Mail wurde automatisch verschickt. Bitte schreiben Sie uns keine Gesundheitsdaten per E-Mail.',
  },
  en: {
    hello: 'Hello,', local: 'local time at the clinic', video: 'by video', pending: 'We still have to confirm the new time.', see: 'See, move or cancel the appointment', show: 'See the appointment', join: 'To the video waiting room (opens on the day of the appointment)',
    secret: 'The link is only for you. Anyone who has it can see and cancel the appointment.', off: 'You can turn reminders off with the link.', open: 'Open link', auto: 'This email was sent automatically. Please do not send us health information by email.',
  },
  ar: {
    hello: 'مرحباً،', local: 'بالتوقيت المحلي للعيادة', video: 'عبر الفيديو', pending: 'لا يزال علينا تأكيد الوقت الجديد.', see: 'عرض الموعد أو نقله أو إلغاؤه', show: 'عرض الموعد', join: 'إلى غرفة انتظار الفيديو (تفتح في يوم الموعد)',
    secret: 'هذا الرابط لك وحدك. من يملكه يمكنه رؤية الموعد وإلغاؤه.', off: 'يمكنك إيقاف التذكيرات من خلال الرابط.', open: 'فتح الرابط', auto: 'أُرسلت هذه الرسالة تلقائياً. يرجى عدم إرسال معلومات صحية إلينا بالبريد الإلكتروني.',
  },
}

const esc = (s: string) => s.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`)
/** One line without control or direction characters, so nothing can start a new header or reorder the text. */
export const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/ {2,}/g, ' ').trim()
const dayOf = (date: string, l: Lang) => new Date(date + 'T12:00Z').toLocaleDateString({ de: 'de-DE', en: 'en-GB', ar: 'ar-EG-u-nu-latn' }[l], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export function render(kind: BookingKind | AccountKind, d: Content): { subject: string; text: string; html: string } {
  const l = d.language, w = WORDS[l], [subject, first] = SAY[kind][l], clinic = oneLine(d.clinic), items = d.items ?? []
  // Each block is a list of lines. A line is text, or a label with a link.
  type Line = string | [string, string]
  const blocks: Line[][] = [[w.hello], [first]]
  for (const i of items) {
    blocks.push([
      `${dayOf(i.date, l)}, ${i.time} (${[w.local, i.video && w.video].filter(Boolean).join(l === 'ar' ? '، ' : ', ')})`,
      ...(kind === 'moved' && i.pending ? [w.pending] : []),
      ...(i.video && ['confirmed', 'reminder', 'video'].includes(kind) ? [[w.join, i.join] as Line] : []),
      [kind === 'cancelled' ? w.show : w.see, i.link],
    ])
  }
  if (d.link) blocks.push([[w.open, d.link]])
  if (items.length && kind !== 'cancelled') blocks.push([w.secret, ...(kind === 'reminder' || kind === 'video' ? [w.off] : [])])
  blocks.push([clinic]); blocks.push([w.auto])
  const text = blocks.map((b) => b.map((x) => (typeof x === 'string' ? x : `${x[0]}:\n${x[1]}`)).join('\n')).join('\n\n') + '\n'
  const html = `<!DOCTYPE html><html lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>`
    + `<body style="margin:0;padding:24px;background:#faf8f5;color:#22223a;font:16px/1.5 Arial,sans-serif"><div style="max-width:560px;margin:0 auto" dir="${l === 'ar' ? 'rtl' : 'ltr'}">`
    + blocks.map((b) => `<p>${b.map((x) => (typeof x === 'string' ? esc(x) : `<a href="${esc(x[1])}" style="color:#1a1a2e">${esc(x[0])}</a>`)).join('<br>')}</p>`).join('') + '</div></body></html>'
  return { subject: oneLine(subject), text, html }
}
