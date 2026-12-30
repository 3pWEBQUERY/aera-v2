'use client';

import { useId } from 'react';
import styles from './mascot.module.css';

export type AstraMood =
  'idle' | 'sleeping' | 'listening' | 'thinking' | 'speaking' | 'working' | 'happy' | 'error';

function Expression({ mood, light }: { mood: AstraMood; light: string }) {
  if (mood === 'sleeping')
    return <path d="M47 93Q56 101 65 93M83 94Q93 102 103 94" fill="none" stroke="#a4e9ff" strokeWidth="5" />;
  if (mood === 'happy')
    return (
      <path
        d="M43 91Q52 70 62 91M82 91Q92 70 102 91M64 105Q72 115 81 105"
        fill="none"
        stroke={light}
        strokeWidth="6"
      />
    );
  return (
    <>
      <g className={styles.gaze}>
        <g className={styles.lids} fill={light}>
          <rect x="43" y="76" width="21" height="26" rx="7" transform="rotate(4 54 89)" />
          <rect x="81" y="76" width="22" height="27" rx="7" transform="rotate(4 92 89)" />
        </g>
        {mood === 'error' && (
          <path
            d="M41 74Q52 73 59 66M88 66Q95 74 106 74M66 110Q73 103 80 110"
            stroke={light}
            strokeWidth="4"
            fill="none"
          />
        )}
      </g>
      {mood === 'speaking' && (
        <path className={styles.mouth} d="M63 108Q72 110 83 108Q82 119 73 119T63 108" fill={light} />
      )}
      {mood === 'working' && (
        <g strokeWidth="4">
          <path d="M51 112h45" stroke="#4a607e" />
          <path d="M51 112h45" className={styles.loader} stroke="var(--led)" />
        </g>
      )}
    </>
  );
}

function Signals({ mood, bubble }: { mood: AstraMood; bubble: string }) {
  switch (mood) {
    case 'sleeping':
      return (
        <>
          <g className={styles.bubble}>
            <circle cx="24" cy="135" r="20" fill={bubble} stroke="#cef4ff" strokeWidth="1.5" />
            <path d="M11 130Q13 123 20 122" stroke="white" strokeWidth="3.5" fill="none" />
            <circle cx="28" cy="148" r="2" fill="white" />
          </g>
          <g stroke="var(--signal)" fill="none" strokeWidth="5" strokeLinejoin="round">
            <path className={styles.snore} d="M12 54h9l-9 10h9" />
            <path className={styles.snore} d="M5 31h13L5 44h13" />
            <path className={styles.snore} d="M26 6h17L26 23h17" />
          </g>
        </>
      );
    case 'listening':
      return (
        <g fill="none" stroke="var(--signal)" strokeWidth="5">
          <path className={styles.wave} d="M12 69q-6 12 0 24" />
          <path className={styles.wave} d="M3 60q-12 21 0 42" />
        </g>
      );
    case 'working':
      return (
        <g className={styles.gear} stroke="var(--signal)" strokeWidth="5" fill="none">
          <circle cx="167" cy="143" r="11" />
          <path d="M167 126v5m0 24v5m-17-17h5m24 0h5m-29-12 4 4m16 16 4 4m0-24-4 4m-16 16-4 4" />
        </g>
      );
    case 'thinking':
      return (
        <g fill="var(--signal)">
          <circle className={styles.dot} cx="20" cy="30" r="4" />
          <circle className={styles.dot} cx="35" cy="20" r="5" />
          <circle className={styles.dot} cx="53" cy="13" r="6" />
        </g>
      );
    case 'happy':
      return (
        <g fill="#ffbb35">
          <path className={styles.spark} d="M24 7Q26 24 42 26Q26 28 24 45Q22 28 6 26Q22 24 24 7" />
          <path
            className={styles.spark}
            d="M174 112Q176 125 188 127Q176 129 174 142Q172 129 160 127Q172 125 174 112"
          />
        </g>
      );
    default:
      return null;
  }
}

export function AstraMascot({ mood, size = 80 }: { mood: AstraMood; size?: number }) {
  const id = useId();
  const paint = (name: string) => `url(#${id}-${name})`;
  const front =
    'M16 82C16 48 30 34 65 33L92 33C130 33 147 48 147 86C147 125 133 141 96 142L68 141C31 139 16 123 16 82Z';
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 192 192"
      width={size}
      height={size}
      className={styles.mascot}
      data-mood={mood}
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id={id + '-shell'} x1="34%" y1="0%" x2="63%" y2="100%">
          <stop stopColor="var(--rim)" />
          <stop offset=".23" stopColor="var(--pearl)" />
          <stop offset=".44" stopColor="var(--clay)" />
          <stop offset=".83" stopColor="var(--shade)" />
          <stop offset="1" stopColor="var(--edge)" />
        </linearGradient>
        <radialGradient id={id + '-frame'} cx=".4" cy=".28" r=".75">
          <stop stopColor="var(--rim)" />
          <stop offset=".59" stopColor="var(--pearl)" />
          <stop offset=".87" stopColor="var(--clay)" />
          <stop offset="1" stopColor="var(--shade)" />
        </radialGradient>
        <linearGradient id={id + '-socket'} x2="0" y2="1">
          <stop stopColor="#030b1b" />
          <stop offset=".55" stopColor="#1b2c43" />
          <stop offset="1" stopColor="#607185" />
        </linearGradient>
        <radialGradient id={id + '-glass'} cx=".38" cy=".05" r="1">
          <stop stopColor="#334864" />
          <stop offset=".59" stopColor="#101d33" />
          <stop offset="1" stopColor="#050914" />
        </radialGradient>
        <linearGradient id={id + '-shine'} x1=".3" x2=".6" y2=".7">
          <stop stopColor="white" stopOpacity=".22" />
          <stop offset="1" stopColor="#97d6ff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + '-light'} x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="var(--led)" />
        </linearGradient>
        <radialGradient id={id + '-bloom'}>
          <stop stopColor="var(--led)" stopOpacity=".32" />
          <stop offset="1" stopColor="var(--led)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + '-bubble'} cx=".35" cy=".25" r=".75">
          <stop stopColor="#e4fbff" stopOpacity=".88" />
          <stop offset=".68" stopColor="#95d8ff" stopOpacity=".7" />
          <stop offset="1" stopColor="#72a3f6" />
        </radialGradient>
        <radialGradient id={id + '-body'} cx=".28" cy=".7" r=".6">
          <stop stopColor="var(--pearl)" />
          <stop offset=".6" stopColor="var(--clay)" />
          <stop offset="1" stopColor="var(--edge)" />
        </radialGradient>
        <radialGradient id={id + '-shadow'}>
          <stop stopColor="#091729" stopOpacity=".48" />
          <stop offset="1" stopColor="#091729" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="98" cy="177" rx="67" ry="10" fill={paint('shadow')} />
      <g className={styles.body}>
        <path className={styles.farArm} d="M75 124Q50 128 53 150Q59 159 71 148Z" fill={paint('shell')} />
        <path
          d="M70 116H126L124 161Q123 177 111 177Q101 177 97 173Q94 170 90 173Q84 178 76 176Q67 175 67 160Z"
          fill={paint('body')}
          stroke="var(--edge)"
        />
        <path d="M81 155l1-5m4 8 2-11m3 8 1-5" stroke="var(--signal)" strokeWidth="3" />
        <path
          className={styles.hand}
          d="M117 136C128 125 142 138 141 150Q141 157 133 157C124 157 114 145 117 136Z"
          fill={paint('frame')}
          stroke="var(--shade)"
        />
      </g>
      <g className={styles.head}>
        <path
          d="M16 82C16 49 26 37 56 29L96 19C126 12 155 19 168 42Q180 63 175 93Q173 114 154 124L130 136Q118 143 93 142L61 141C25 138 16 117 16 82Z"
          fill={paint('shell')}
          stroke="var(--outline)"
          strokeWidth="1.5"
        />
        <path d={front} fill={paint('frame')} stroke="var(--outline)" strokeWidth="1.3" />
        <path
          d="M23 54Q33 35 66 35H92Q127 35 138 55"
          stroke="white"
          strokeOpacity=".32"
          strokeWidth="2.5"
          fill="none"
        />
        <path
          d="M151 72Q151 66 158 64L161 63Q167 62 167 69V89Q167 96 161 99L157 101Q151 103 151 96Z"
          fill={paint('body')}
          stroke="var(--edge)"
          strokeWidth="1.5"
        />
        <path d="M159 75v14" stroke="var(--led)" strokeWidth="4" />
        <path
          d="M25 82C25 53 37 44 66 43H92C122 43 135 57 135 86Q135 133 93 132L65 131Q25 130 25 82"
          fill={paint('socket')}
          stroke="var(--outline)"
          strokeWidth="2"
        />
        <path
          d="M28 83Q28 47 64 47H91C119 47 131 59 131 86Q131 128 93 128L65 127Q28 126 28 83"
          fill={paint('glass')}
        />
        <path d="M31 83Q31 49 65 49H91Q113 49 122 62Q71 60 31 95Z" fill={paint('shine')} />
        <path d="M40 63Q44 57 52 55" stroke="#e7f7ff" strokeOpacity=".44" strokeWidth="3" fill="none" />
        <ellipse cx="73" cy="91" rx="46" ry="33" fill={paint('bloom')} />
        <Expression mood={mood} light={paint('light')} />
      </g>
      <Signals mood={mood} bubble={paint('bubble')} />
    </svg>
  );
}
