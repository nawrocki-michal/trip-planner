import { h, replace } from '@trip-planner/dom';
import { formatDateRange, type MessageKey, t } from '@trip-planner/i18n';
import type { TripDocument } from '@trip-planner/schema';
import { type QuestionPayload, renderQuestion } from './form.ts';
import { type Published, previewPanel } from './preview-panel.ts';
import { askModel, resultText, startWidget, type ToolResult, tellModel } from './shared.ts';

interface Payload {
  trip_id: string;
  stage: string;
  completeness: number;
  questions: QuestionPayload[];
  outline?: string | null;
  assumed_dates?: { start: string; end: string };
}

/**
 * The whole interview happens here: each round is saved with update_brief and the next one
 * replaces it, without messages in the chat (hosts put those in the composer for the user to
 * send). The model only hears from the widget through model context, and once at the end.
 */
const widget = startWidget('questions', { onResult: (r) => void resume(r) });
let resumed = false;

/**
 * The host replays the original tool result when a conversation is reopened: ask the server
 * where the trip stands and continue from there (a later round, the plan or the preview).
 */
async function resume(r: ToolResult) {
  const p = r.structuredContent as Payload | undefined;
  if (resumed || !p?.trip_id) return show(r);
  resumed = true;
  try {
    const now = await widget.call('trip_progress', { trip_id: p.trip_id });
    const sc = now.structuredContent as { stage?: string; interview?: Payload } | undefined;
    if (!now.isError && sc?.interview && sc.stage !== p.stage) {
      return show({ structuredContent: sc.interview as unknown as Record<string, unknown> });
    }
    if (!now.isError && sc?.interview && sc.interview.completeness > p.completeness)
      return show({ structuredContent: sc.interview as unknown as Record<string, unknown> });
  } catch {
    // no progress available – show what the host gave us
  }
  show(r);
}
let people = 2;
/** Pasted text (booking confirmations) for the model to read when it writes the plan. */
const notes: string[] = [];

function header(p: Payload) {
  return h(
    'div',
    { class: 'whead' },
    h('span', { class: 'area' }, t(`w.stage.${p.stage}` as MessageKey)),
    h(
      'div',
      { class: 'progress', 'aria-hidden': 'true' },
      h('i', { style: { width: `${p.completeness}%` } }),
    ),
    h('span', { class: 'hint' }, t('w.completeness', { n: p.completeness })),
  );
}

interface Progress {
  stage: string;
  days: number;
  missing_modules: string[];
  previewed_at: string | null;
  preview_url: string | null;
  quality: { errors: string[]; warnings: string[] } | null;
  published: Published | null;
}

const POLL_MS = 3000;
const POLL_FOR_MS = 30 * 60_000;
let polling = false;

/** A checklist row: done, in progress or waiting. */
function step(label: string, state: 'done' | 'now' | 'todo') {
  const mark = state === 'done' ? '✓' : state === 'now' ? '…' : '·';
  return h(
    'li',
    { class: `pstep ${state}` },
    h('span', { class: 'mark', 'aria-hidden': 'true' }, mark),
    label,
  );
}

/**
 * After “Generate plan” the same window follows Claude's work: progress while it writes the
 * plan, then the preview with “Publish”, then the link. No new windows in the chat.
 */
function follow(tripId: string, opts: { askedAt?: number } = {}) {
  if (polling) return;
  polling = true;
  const started = Date.now();
  let shownPreview: string | null = null;
  let publishedUrl: string | null = null;
  const fallback = h(
    'div',
    { class: 'wcard hintcard' },
    h('p', null, t('w.generate_fallback')),
    h(
      'button',
      {
        class: 'btn',
        type: 'button',
        on: {
          click: async (ev) => {
            try {
              await navigator.clipboard.writeText(t('w.generate_word'));
            } catch {
              // clipboard may be blocked in the frame; the word is short enough to type
            }
            (ev.currentTarget as HTMLButtonElement).textContent = t('w.copied');
          },
        },
      },
      t('w.copy_word', { word: t('w.generate_word') }),
    ),
  );
  const renderProgress = (pr: Pick<Progress, 'days' | 'stage' | 'missing_modules'>) => {
    const started_work = pr.days > 0 || pr.stage === 'generated';
    // Claude has not started a minute after the click: the message probably did not arrive.
    // Hosts may only put the message into the chat box: until Claude starts, say how to send it.
    const waitedLong = opts.askedAt !== undefined;
    replace(
      widget.root,
      h(
        'div',
        { class: 'wrap' },
        h('div', { class: 'whead' }, h('span', { class: 'area' }, t('w.generating'))),
        h(
          'div',
          { class: 'wcard' },
          h(
            'ol',
            { class: 'psteps' },
            step(t('w.step.research'), started_work ? 'done' : 'now'),
            step(t('w.step.days'), pr.days > 0 ? 'done' : started_work ? 'now' : 'todo'),
            step(
              t('w.step.modules'),
              pr.days > 0 && !pr.missing_modules.length ? 'done' : pr.days > 0 ? 'now' : 'todo',
            ),
            step(t('w.step.preview'), pr.days > 0 && !pr.missing_modules.length ? 'now' : 'todo'),
          ),
          h('p', { class: 'hint' }, t('w.generating_lead')),
        ),
        !started_work && waitedLong ? fallback : null,
      ),
    );
  };
  const tick = async () => {
    let r: ToolResult;
    try {
      r = await widget.call('trip_progress', { trip_id: tripId });
    } catch {
      return schedule();
    }
    const pr = r.structuredContent as unknown as Progress | undefined;
    const doc = r._meta?.doc as TripDocument | undefined;
    if (!pr) return schedule();
    if (pr.previewed_at && doc) {
      const key = `${pr.previewed_at}|${pr.published?.version ?? 0}`;
      if (key !== shownPreview && !publishedUrl) {
        shownPreview = key;
        replace(
          widget.root,
          previewPanel(widget, {
            tripId,
            doc,
            previewUrl: pr.preview_url,
            quality: pr.quality,
            published: pr.published,
            onPublished: (p) => {
              publishedUrl = p.url;
            },
          }),
        );
      }
      return schedule();
    }
    renderProgress(pr);
    schedule();
  };
  const schedule = () => {
    if (publishedUrl || Date.now() - started > POLL_FOR_MS) {
      polling = false;
      return;
    }
    setTimeout(() => void tick(), POLL_MS);
  };
  renderProgress({ days: 0, stage: 'ready', missing_modules: [] });
  void tick();
}

function ready(p: Payload) {
  const button = h('button', { class: 'primary', type: 'button' }, t('w.generate')) as HTMLButtonElement;
  const status = h('p', { class: 'hint', role: 'status' });
  button.addEventListener('click', async () => {
    button.disabled = true;
    const extra = notes.length ? `\n${t('w.msg.more')}\n${notes.join('\n')}` : '';
    // Even if the host keeps the message in the composer, Claude knows what to do with any reply.
    await tellModel(
      widget,
      `Trip Planner (trip_id: ${p.trip_id}): the user clicked “Generate plan”. On their next message (e.g. “generate”) call get_planning_context (trip_id: ${p.trip_id}) straight away.${extra}`,
    );
    try {
      await askModel(widget, `${t('w.msg.generate')} (Trip Planner, trip_id: ${p.trip_id})${extra}`, status);
    } catch {
      // shown by the fallback in the progress view
    }
    follow(p.trip_id, { askedAt: Date.now() });
  });
  replace(
    widget.root,
    h(
      'div',
      { class: 'wrap' },
      header(p),
      h('div', { class: 'wcard' }, h('h3', null, t('w.ready_title')), h('p', null, t('w.ready_lead'))),
      h('div', { class: 'actions' }, button, status),
    ),
  );
}

function show(r: ToolResult) {
  const p = r.structuredContent as Payload | undefined;
  if (!p?.trip_id) return;
  // Reopened later: the plan is being written or exists – show its progress or preview.
  if (p.stage === 'generated') {
    follow(p.trip_id);
    return;
  }
  if (!p.questions.length) {
    if (p.stage === 'ready') ready(p);
    return;
  }
  const partyQ = p.questions.flatMap((q) => q.current ?? []).find((c) => c.field === 'party');
  if (partyQ) people = (partyQ.value as { adults?: number }).adults ?? people;

  const rendered = p.questions.map((q) => renderQuestion(q, people));
  const status = h('p', { class: 'hint', role: 'status' });
  const submit = h('button', { class: 'primary', type: 'button' }, t('w.submit')) as HTMLButtonElement;
  submit.addEventListener('click', async () => {
    const parts = rendered.map((q) => q.collect());
    const free = parts.flatMap((x) => x.free);
    // A question left empty means "not sure": the server assumes a default, so the form always
    // moves on (an optional round needs no ticking of every box).
    const sent = parts.flatMap((x, i) =>
      x.answers.length ? x.answers : p.questions[i]!.fields.map((field) => ({ field, dont_know: true })),
    );
    submit.disabled = true;
    status.textContent = t('w.saving');
    notes.push(...free);
    try {
      const next = await widget.call('update_brief', { trip_id: p.trip_id, answers: sent });
      if (next.isError) {
        status.textContent = `${t('w.fix')} ${resultText(next).split('\n').slice(1, 4).join(' ')}`;
        submit.disabled = false;
        return;
      }
      const np = next.structuredContent as unknown as Payload;
      await tellModel(
        widget,
        [
          `Trip Planner (trip_id: ${p.trip_id}): the user is filling in the form, stage ${np.stage}, completeness ${np.completeness}%.`,
          'Do not ask questions in the chat – the form leads the way. When the brief is ready, the user will click “Generate plan”.',
          free.length ? `Pasted by the user:\n${free.join('\n')}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
      );
      show(next);
    } catch {
      status.textContent = t('w.error');
      submit.disabled = false;
    }
  });

  replace(
    widget.root,
    h(
      'div',
      { class: 'wrap' },
      header(p),
      p.assumed_dates
        ? h(
            'p',
            { class: 'note' },
            t('w.assumed_dates', { range: formatDateRange(p.assumed_dates.start, p.assumed_dates.end) }),
          )
        : null,
      p.outline ? h('p', { class: 'note' }, p.outline) : null,
      rendered.map((q) => q.node),
      h('div', { class: 'actions' }, submit, status),
    ),
  );
}
