import { ImageResponse } from 'next/og';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { t } from '@/lib/translation';
import { getCanonicalSiteLabel } from '@/lib/public-urls';
import type { LanguageCode } from '@/lib/types';

export type OpenGraphLocale = LanguageCode;

type OpenGraphCopy = {
  eyebrow: string;
  titleLines: string[];
  titleFontSize: number;
  footer: string;
};

const OPEN_GRAPH_COPY: Record<OpenGraphLocale, OpenGraphCopy> = {
  IT: {
    eyebrow: 'Cultura quotidiana',
    titleLines: ['Il giorno da', 'custodire'],
    titleFontSize: 134,
    footer: 'Un foglio quotidiano di cultura, memoria e ascolto.',
  },
  EN: {
    eyebrow: 'Daily culture',
    titleLines: ['A day to', 'keep'],
    titleFontSize: 144,
    footer: 'A daily page of culture, memory, and listening.',
  },
  FR: {
    eyebrow: 'Culture quotidienne',
    titleLines: ['Un jour à', 'garder'],
    titleFontSize: 136,
    footer: 'Une page quotidienne de culture, de mémoire et d’écoute.',
  },
  DE: {
    eyebrow: 'Tägliche Kultur',
    titleLines: ['Ein Tag zum', 'Bewahren'],
    titleFontSize: 130,
    footer: 'Ein tägliches Blatt für Kultur, Erinnerung und Zuhören.',
  },
  ES: {
    eyebrow: 'Cultura diaria',
    titleLines: ['Un día para', 'guardar'],
    titleFontSize: 132,
    footer: 'Una página diaria de cultura, memoria y escucha.',
  },
  PT: {
    eyebrow: 'Cultura quotidiana',
    titleLines: ['Um dia para', 'guardar'],
    titleFontSize: 128,
    footer: 'Uma página diária de cultura, memória e escuta.',
  },
};

const janeAustAsset = readFile(join(process.cwd(), 'public/fonts/JaneAust.ttf'));
const imFellRegularAsset = readFile(join(process.cwd(), 'public/fonts/IMFellDoublePica-Regular.ttf'));
const imFellItalicAsset = readFile(join(process.cwd(), 'public/fonts/IMFellDoublePica-Italic.ttf'));
const janeAustFont = janeAustAsset;
const imFellRegularFont = imFellRegularAsset;
const imFellItalicFont = imFellItalicAsset;
const dayAtlasLogoWidth = 320;
const dayAtlasLogoHeight = dayAtlasLogoWidth * (300.208 / 1539.942);
const dayAtlasLogoAsset = readFile(join(process.cwd(), 'public/brand/day-atlas-lockup-writers-blood.svg'));
const dayAtlasLogoSource = dayAtlasLogoAsset.then((data) => `data:image/svg+xml;base64,${data.toString('base64')}`);
const notebookBackgroundAsset = readFile(join(process.cwd(), 'public/images/sfondo-taccuino-og.jpg'));
const notebookBackgroundSource = notebookBackgroundAsset.then((data) => `data:image/jpeg;base64,${data.toString('base64')}`);
const openGraphRendererSource = readFile(join(process.cwd(), 'app/opengraph-image-shared.tsx'), 'utf8');
const imageIdByLocale = new Map<OpenGraphLocale, Promise<string>>();

function getOpenGraphImageId(locale: OpenGraphLocale) {
  let imageId = imageIdByLocale.get(locale);
  if (!imageId) {
    imageId = Promise.all([
      openGraphRendererSource,
      dayAtlasLogoAsset,
      janeAustAsset,
      imFellRegularAsset,
      imFellItalicAsset,
      notebookBackgroundAsset,
    ]).then(([renderer, logo, janeAust, imFellRegular, imFellItalic, background]) => {
      const digest = createHash('sha256')
        .update(renderer)
        .update(logo)
        .update(janeAust)
        .update(imFellRegular)
        .update(imFellItalic)
        .update(background)
        .update(JSON.stringify({
          locale,
          copy: OPEN_GRAPH_COPY[locale],
          title: t('dayTitle', locale),
          subtitle: t('dayHeroSubtitle', locale),
          siteLabel: getCanonicalSiteLabel(),
        }))
        .digest('hex')
        .slice(0, 16);
      return `v${digest}`;
    });
    imageIdByLocale.set(locale, imageId);
  }
  return imageId;
}

export async function getOpenGraphImageMetadata(locale: OpenGraphLocale) {
  const id = await getOpenGraphImageId(locale);
  const title = t('dayTitle', locale);
  const subtitle = t('dayHeroSubtitle', locale);
  return [{
    id,
    alt: `${title}: ${subtitle}`,
    size: { width: 1200, height: 630 },
    contentType: 'image/png',
  }];
}

export function renderOpenGraphImage(locale: OpenGraphLocale) {
  return Promise.all([
    janeAustFont,
    imFellRegularFont,
    imFellItalicFont,
    dayAtlasLogoSource,
    notebookBackgroundSource,
  ]).then(([janeAust, imFellRegular, imFellItalic, dayAtlasLogo, notebookBackground]) => {
    const copy = OPEN_GRAPH_COPY[locale];

    return new ImageResponse(
      (
        <div
          style={{
            background: '#f2ebdf',
            color: '#2a2522',
            display: 'flex',
            height: '100%',
            overflow: 'hidden',
            position: 'relative',
            width: '100%',
          }}
        >
          <img
            alt=""
            height="630"
            src={notebookBackground}
            width="1200"
            style={{
              height: '100%',
              inset: 0,
              objectFit: 'cover',
              opacity: 0.1,
              position: 'absolute',
              width: '100%',
            }}
          />
          <div
            style={{
              background:
                'linear-gradient(180deg, rgba(248, 244, 235, 0.96) 0%, rgba(252, 250, 245, 0.96) 48%, rgba(248, 244, 235, 0.97) 100%)',
              display: 'flex',
              inset: 0,
              position: 'absolute',
            }}
          />
          <div
            style={{
              background: 'rgba(255, 252, 246, 0.82)',
              border: '1px solid rgba(104, 73, 50, 0.14)',
              display: 'flex',
              inset: '44px 56px',
              position: 'absolute',
            }}
          />
          <div
            style={{
              border: '1px solid rgba(181, 149, 106, 0.36)',
              display: 'flex',
              inset: '25px',
              position: 'absolute',
            }}
          />
          <div
            style={{
              alignItems: 'center',
              display: 'flex',
              justifyContent: 'space-between',
              left: '88px',
              position: 'absolute',
              right: '88px',
              top: '69px',
            }}
          >
            <div
              style={{
                alignItems: 'flex-start',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <img
                alt=""
                height={dayAtlasLogoHeight}
                src={dayAtlasLogo}
                width={dayAtlasLogoWidth}
                style={{
                  display: 'block',
                  height: dayAtlasLogoHeight,
                  objectFit: 'contain',
                  width: dayAtlasLogoWidth,
                }}
              />
              <div
                style={{
                  background: '#a75545',
                  display: 'flex',
                  height: 1,
                  marginTop: 8,
                  opacity: 0.58,
                  width: 70,
                }}
              />
            </div>
            <div
              style={{
                color: '#8b604b',
                display: 'flex',
                fontFamily: 'IM Fell Double Pica',
                fontSize: 21,
                letterSpacing: '0.13em',
                textTransform: 'uppercase',
              }}
            >
              {copy.eyebrow}
            </div>
          </div>
          <div
            style={{
              alignItems: 'center',
              bottom: '92px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              left: '80px',
              position: 'absolute',
              right: '80px',
              top: '126px',
            }}
          >
            <div
              style={{
                alignItems: 'center',
                color: '#24201d',
                display: 'flex',
                flexDirection: 'column',
                fontFamily: 'JaneAusten',
                fontSize: copy.titleFontSize,
                letterSpacing: '0.012em',
                lineHeight: 0.82,
                textAlign: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              {copy.titleLines.map((line) => (
                <div key={line} style={{ display: 'flex' }}>
                  {line}
                </div>
              ))}
            </div>
            <div
              style={{
                alignItems: 'center',
                display: 'flex',
                height: 10,
                justifyContent: 'center',
                marginBottom: 16,
                marginTop: 16,
                width: 250,
              }}
            >
              <div
                style={{
                  background: '#b5956a',
                  display: 'flex',
                  height: 2,
                  opacity: 0.5,
                  width: 92,
                }}
              />
              <div
                style={{
                  background: '#a75545',
                  borderRadius: '50%',
                  display: 'flex',
                  height: 7,
                  marginLeft: 13,
                  marginRight: 13,
                  opacity: 0.76,
                  width: 7,
                }}
              />
              <div
                style={{
                  background: '#b5956a',
                  display: 'flex',
                  height: 2,
                  opacity: 0.5,
                  width: 92,
                }}
              />
            </div>
            <div
              style={{
                alignItems: 'center',
                color: '#554c47',
                display: 'flex',
                flexDirection: 'column',
                fontFamily: 'IM Fell Double Pica',
                fontSize: 34,
                fontStyle: 'italic',
                lineHeight: 1.16,
                textAlign: 'center',
                width: '1000px',
              }}
            >
              {t('dayHeroSubtitle', locale)}
            </div>
          </div>
          <div
            style={{
              alignItems: 'flex-end',
              bottom: '64px',
              display: 'flex',
              justifyContent: 'space-between',
              left: '88px',
              position: 'absolute',
              right: '88px',
            }}
          >
            <div
              style={{
                color: '#715f53',
                display: 'flex',
                fontFamily: 'IM Fell Double Pica',
                fontSize: 20,
                fontStyle: 'italic',
              }}
            >
              {copy.footer}
            </div>
            <div
              style={{
                color: '#87694d',
                display: 'flex',
                fontFamily: 'IM Fell Double Pica',
                fontSize: 18,
                letterSpacing: '0.1em',
              }}
            >
              {getCanonicalSiteLabel()}
            </div>
          </div>
        </div>
      ),
      {
        height: 630,
        width: 1200,
        fonts: [
          {
            name: 'JaneAusten',
            data: janeAust,
            style: 'normal',
            weight: 400,
          },
          {
            name: 'IM Fell Double Pica',
            data: imFellRegular,
            style: 'normal',
            weight: 400,
          },
          {
            name: 'IM Fell Double Pica',
            data: imFellItalic,
            style: 'italic',
            weight: 400,
          },
        ],
      }
    );
  });
}
