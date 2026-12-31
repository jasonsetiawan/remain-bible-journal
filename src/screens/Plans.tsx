import { useState } from 'react'
import { choosePlan, type PlanPlace } from '../db'
import { PLANS, followed, readingLabel, type Plan } from '../lib/plans'
import { t } from '../text'
import { Icon, RoundButton, Sheet, go, leaveTo } from '../ui'

/** On the tracker: the plan being followed, or an invitation to choose one. */
export function PlanCard({ places, onRead }: { places: PlanPlace[]; onRead: (plan: Plan, day: number) => void }) {
  const now = followed(places)
  if (!now) {
    return (
      <section className="card action">
        <div><h2>{t('Follow a reading plan')}</h2><p className="muted">{t('Unsure where to start? A reading plan helps you read a little each day. If you miss a day, it waits for you.')}</p></div>
        <button type="button" className="button" onClick={() => go('/plans')}>{t('Choose a plan')}</button>
      </section>
    )
  }
  const { plan, place, finished } = now
  return (
    <section className="card action plan" aria-label={t(plan.name)}>
      <div className="row">
        <div>
          <h2>{t(plan.name)}</h2>
          <p className="small muted">{t('Day {n} of {total}', { n: Math.min(place.day, plan.days), total: plan.days })}</p>
        </div>
        <button type="button" className="pill" onClick={() => go('/plans')}>{t('Plans')}</button>
      </div>
      <div className="track"><i style={{ width: `${((place.day - 1) / plan.days) * 100}%` }} /></div>
      {finished ? (
        <div><h2>{t('You finished this plan')}</h2><p className="muted">{t("Choose another one when you're ready.")}</p></div>
      ) : (
        <>
          <div><p className="small muted">{t('Next reading')}</p><h2>{readingLabel(plan, place.day)}</h2></div>
          <div className="pair">
            <button type="button" className="button quiet" onClick={() => onRead(plan, place.day)}>{t('Mark as read')}</button>
            <button type="button" className="button" onClick={() => go('/entry/new/tracker')}>{t('Write')}</button>
          </div>
        </>
      )}
    </section>
  )
}

/** On the Journal screen: the next reading. Tapping it starts an entry. */
export function NextReading({ places }: { places: PlanPlace[] }) {
  const now = followed(places)
  if (!now || now.finished) return null
  const { plan, place } = now
  return (
    <button type="button" className="card plan-row" onClick={() => go('/entry/new')}>
      <span>
        <span className="small muted">{t('{name}, day {n} of {total}', { name: t(plan.name), n: place.day, total: plan.days })}</span>
        <strong>{readingLabel(plan, place.day)}</strong>
      </span>
      <Icon name="forward" size={18} />
    </button>
  )
}

export function PlansScreen({ places }: { places: PlanPlace[] }) {
  const [open, setOpen] = useState<Plan>()
  const now = followed(places)
  /** Where someone would continue. A finished plan starts again. */
  const dayIn = (plan: Plan) => {
    const day = places.find((p) => p.id === plan.id)?.day ?? 1
    return day > plan.days ? 1 : day
  }
  const state = (plan: Plan) => {
    if (now?.plan === plan) return now.finished ? t('You finished this plan') : t('On this plan, day {n} of {total}', { n: now.place.day, total: plan.days })
    return dayIn(plan) > 1 ? t('Saved at day {n} of {total}', { n: dayIn(plan), total: plan.days }) : ''
  }
  const close = () => setOpen(undefined)
  const choose = (id?: string) => void choosePlan(id).then(() => leaveTo('/tracker'))

  return (
    <main className="stack wide">
      <header className="row">
        <RoundButton icon="back" label={t('Back to Tracker')} onClick={() => leaveTo('/tracker')} />
        <h1 className="bar-title">{t('Reading plans')}</h1>
      </header>
      <div className="stack">
        {PLANS.map((plan) => (
          <button key={plan.id} type="button" className={now?.plan === plan ? 'card plan-row now' : 'card plan-row'} onClick={() => setOpen(plan)}>
            <span>
              <strong>{t(plan.name)}</strong>
              <span className="muted">{t(plan.help)}</span>
              <span className="small muted">{t(plan.info)}</span>
              {state(plan) && <span className="small semibold">{state(plan)}</span>}
            </span>
            <Icon name="forward" size={18} />
          </button>
        ))}
      </div>

      {open && now && !now.finished && now.plan !== open ? (
        <Sheet label={t('Switch plan')} onClose={close}>
          <h2>{t('Switch to {name}?', { name: t(open.name) })}</h2>
          <p>{t("From now on, you'll follow {name} instead of {old}. Are you sure?", { name: t(open.name), old: t(now.plan.name) })}</p>
          <p className="tile">{t('Your place in {name}, day {n} of {total}, is saved. You can go back to it any time.', { name: t(now.plan.name), n: now.place.day, total: now.plan.days })}</p>
          <div className="pair">
            <button type="button" className="button plain" onClick={close}>{t('Keep current plan')}</button>
            <button type="button" className="button" onClick={() => choose(open.id)}>{t('Switch plan')}</button>
          </div>
        </Sheet>
      ) : open && (
        <Sheet label={t(open.name)} onClose={close}>
          <div><h2>{t(open.name)}</h2><p className="muted">{t(open.help)}</p><p className="small muted">{t(open.info)}</p></div>
          <dl>
            {[0, 1, 2].map((i) => dayIn(open) + i).filter((day) => day <= open.days).map((day) => (
              <div key={day}><dt>{t('Day {n}', { n: day })}</dt><dd>{readingLabel(open, day)}</dd></div>
            ))}
          </dl>
          {now?.plan === open && !now.finished ? (
            <>
              <p className="small muted">{t('If you stop, your place is saved.')}</p>
              <div className="pair">
                <button type="button" className="button plain" onClick={() => choose()}>{t('Stop plan')}</button>
                <button type="button" className="button" onClick={close}>{t('Keep going')}</button>
              </div>
            </>
          ) : (
            <div className="pair">
              <button type="button" className="button plain" onClick={close}>{t('Cancel')}</button>
              <button type="button" className="button" onClick={() => choose(open.id)}>
                {dayIn(open) > 1 ? t('Continue from day {n}', { n: dayIn(open) }) : t('Start plan')}
              </button>
            </div>
          )}
        </Sheet>
      )}
    </main>
  )
}
