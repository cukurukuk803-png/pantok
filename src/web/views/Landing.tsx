import { Icon } from '../components/Icons';

export function Landing({ t, onEnter }: { t: (key: string) => string; onEnter: () => void }) {
  return (
    <div className="landing" role="dialog" aria-modal="true" aria-label="Pantok">
      <div className="landing-glow landing-glow-a" aria-hidden="true" />
      <div className="landing-glow landing-glow-b" aria-hidden="true" />
      <div className="landing-top">
        <span className="landing-mark" aria-hidden="true">
          <Icon name="play" size={22} />
        </span>
        <span className="landing-word">PANTOK</span>
      </div>
      <div className="landing-hero">
        <p className="landing-kicker">{t('landing.kicker')}</p>
        <h1 className="landing-title">
          {t('landing.tagline1')}
          <br />
          <span>{t('landing.tagline2')}</span>
        </h1>
        <p className="landing-sub">{t('landing.sub')}</p>
        <div className="landing-features">
          <div className="landing-feature">
            <span className="landing-ico"><Icon name="heart" size={17} /></span>
            <div>
              <strong>{t('landing.f1t')}</strong>
              <small>{t('landing.f1d')}</small>
            </div>
          </div>
          <div className="landing-feature">
            <span className="landing-ico"><Icon name="comment" size={17} /></span>
            <div>
              <strong>{t('landing.f2t')}</strong>
              <small>{t('landing.f2d')}</small>
            </div>
          </div>
          <div className="landing-feature">
            <span className="landing-ico"><Icon name="archive" size={17} /></span>
            <div>
              <strong>{t('landing.f3t')}</strong>
              <small>{t('landing.f3d')}</small>
            </div>
          </div>
        </div>
      </div>
      <div className="landing-foot">
        <button className="btn btn-primary btn-block landing-cta" onClick={onEnter}>
          <Icon name="play" size={18} />
          {t('landing.cta')}
        </button>
        <p className="landing-note">
          <Icon name="unmute" size={14} />
          {t('landing.sound')}
        </p>
        <p className="landing-terms">{t('landing.terms')}</p>
      </div>
    </div>
  );
}
