import { Refusal } from './ask.ts';

/** What went wrong, and the field it is about, where it is about one. */
export interface Fault {
  field?: string;
  text: string;
}

const FAULTS: Record<string, Fault> = {
  invalid_username: { field: 'username', text: 'Use 3 to 16 letters, numbers or _.' },
  bad_username: { field: 'username', text: 'Pick another username.' },
  no_player: { field: 'username', text: 'Nobody here has that username.' },
  not_yours: { field: 'username', text: 'That account is someone else’s.' },
  invalid_password: { field: 'password', text: 'Use 8 to 100 characters.' },
  invalid_next: { field: 'next', text: 'Use 8 to 100 characters.' },
  wrong_password: { field: 'password', text: 'That password isn’t right.' },
  too_many_tries: { field: 'password', text: 'Too many tries. Wait 15 minutes.' },
  invalid_first: { field: 'first', text: 'Use letters only.' },
  invalid_last: { field: 'last', text: 'Use letters only.' },
  invalid_email: { field: 'email', text: 'Check the email address.' },
  no_email: { text: 'Codes can’t be sent right now.' },
  too_many_codes: { text: 'Wait a minute, then try again.' },
  no_more_codes: { text: 'No more codes today.' },
  wrong_code: { field: 'digits', text: 'That code isn’t right.' },
  code_expired: { field: 'digits', text: 'That code has ended. Send another.' },
  invalid_code: { field: 'code', text: 'Use 2 to 16 letters or numbers.' },
  bad_code: { field: 'code', text: 'Pick another short code.' },
  code_taken: { field: 'code', text: 'Another DSP has that short code.' },
  no_dsp: { field: 'code', text: 'No DSP has that short code.' },
  invalid_name: { field: 'name', text: 'Check the DSP name.' },
  invalid_station: { field: 'station', text: 'Use one like DNX4.' },
  too_many_claims: { text: 'This email already has 5 DSPs.' },
  too_many: { text: 'Too many tries. Wait a minute.' },
  owner: { text: 'Make someone else the owner first.' },
  dsp_waiting: { text: 'Games isn’t ready for your DSP yet.' },
  dsp_full: { text: 'This DSP is full.' },
  gone: { text: 'They are no longer here.' },
  changed: { text: 'That just changed. Try again.' },
  not_admin: { text: 'Signed out.' },
};

/** What to say of a failure. */
export function faultOf(failure: unknown): Fault {
  if (!(failure instanceof Refusal)) return { text: 'Couldn’t connect. Try again.' };
  if (failure.code === 'username_taken')
    return { field: 'username', text: `Taken. Try ${String(failure.more.free)}.` };
  return FAULTS[failure.code] ?? { text: 'Something went wrong. Try again.' };
}
