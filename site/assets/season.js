/* Beijing civil dates of the four season-opening solar terms. Four digits per
 * year give the day of February, May, August and November, respectively.
 * Hong Kong Observatory, Gregorian–Lunar Calendar Conversion Table, UTC+8:
 * https://www.hko.gov.hk/en/gts/time/conversion1_text.htm
 */
(() => {
  'use strict';
  const firstYear = 2000;
  const startDays = [
    '4577', '4577', '4687', '4688', '4577', '4577', '4577', '4688', '4577', '4577', // 2000–2009
    '4577', '4688', '4577', '4577', '4577', '4688', '4577', '3577', '4577', '4688', // 2010–2019
    '4577', '3577', '4577', '4688', '4577', '3577', '4577', '4687', '4577', '3577', // 2020–2029
    '4577', '4687', '4577', '3577', '4577', '4577', '4577', '3577', '4577', '4577', // 2030–2039
    '4577', '3577', '4577', '4577', '4577', '3577', '4577', '4577', '4577', '3577', // 2040–2049
    '3577', '4577', '4577', '3577', '3577', '4577', '4577', '3577', '3577', '4577', // 2050–2059
    '4576', '3577', '3577', '4577', '4576', '3577', '3577', '4577', '4466', '3577', // 2060–2069
    '3577', '4577', '4466', '3577', '3577', '4577', '4466', '3577', '3577', '4577', // 2070–2079
    '4466', '3577', '3577', '3577', '4466', '3577', '3577', '3577', '4466', '3577', // 2080–2089
    '3577', '3577', '4466', '3576', '3577', '3577', '4466', '3566', '3577', '3577', // 2090–2099
    '4577', // 2100
  ];
  const day = 86_400_000;
  const beijingOffset = 8 * 3_600_000;

  // Outside the published table, use the Sun's apparent ecliptic longitude
  // at the end of the Beijing day (Meeus, Astronomical Algorithms, ch. 25).
  function estimatedSeason(nextMidnight) {
    const t = (nextMidnight / day + 2440587.5 - 2451545) / 36525;
    const radians = Math.PI / 180;
    const meanLongitude = 280.46646 + t * (36000.76983 + .0003032 * t);
    const anomaly = (357.52911 + t * (35999.05029 - .0001537 * t)) * radians;
    const center = (1.914602 - t * (.004817 + .000014 * t)) * Math.sin(anomaly)
      + (.019993 - .000101 * t) * Math.sin(2 * anomaly) + .000289 * Math.sin(3 * anomaly);
    const longitude = meanLongitude + center - .00569 - .00478 * Math.sin((125.04 - 1934.136 * t) * radians);
    const quadrant = Math.floor((((longitude + 45) % 360) + 360) % 360 / 90);
    return ['spring', 'summer', 'autumn', 'winter'][quadrant];
  }

  function seasonAt(now) {
    const local = new Date(now + beijingOffset);
    const starts = startDays[local.getUTCFullYear() - firstYear];
    if (!starts) return estimatedSeason((Math.floor((now + beijingOffset) / day) + 1) * day - beijingOffset - 1);
    const date = (local.getUTCMonth() + 1) * 100 + local.getUTCDate();
    if (date < 200 + Number(starts[0])) return 'winter';
    if (date < 500 + Number(starts[1])) return 'spring';
    if (date < 800 + Number(starts[2])) return 'summer';
    if (date < 1100 + Number(starts[3])) return 'autumn';
    return 'winter';
  }

  let timer;
  function refresh() {
    const now = Date.now();
    document.documentElement.dataset.season = seasonAt(now);
    if (document.readyState !== 'loading') {
      let themeColor = document.querySelector('meta[name="theme-color"]');
      if (!themeColor) {
        themeColor = document.createElement('meta');
        themeColor.name = 'theme-color';
        document.head.append(themeColor);
      }
      themeColor.content = getComputedStyle(document.documentElement).getPropertyValue('--season-paper').trim();
    }
    clearTimeout(timer);
    timer = setTimeout(refresh, day - ((now + beijingOffset) % day) + 20);
  }

  refresh();
  document.addEventListener('DOMContentLoaded', refresh, {once: true});
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
})();
