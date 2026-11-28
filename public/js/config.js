// 영화제 설정. 내년(2027)에 다시 쓰려면 이 파일의 날짜·이름만 바꾸면 된다.
window.SIFF_CONFIG = {
  festivalName: '서울독립영화제2026',
  shortName: 'SIFF 2026',
  year: 2026,
  startDate: '2026-11-25',
  endDate: '2026-12-04',

  siffOrigin: 'https://siff.kr',
  timetablePath: '/screening/timetable/',

  // 극장 구분. siteNo는 화면 표시용이고, 실제 조회 코드는 wrangler.jsonc의 CGV_SITES가 정한다.
  theaters: [
    { key: 'apgujeong', name: 'CGV압구정', short: '압구정', siteNo: '0040', match: /압구정|apgujeong/i },
    { key: 'cheongdam', name: 'CGV청담씨네시티', short: '청담', siteNo: '0107', match: /청담|cheongdam/i },
  ],

  // CGV에서 SIFF 상영작 제목 앞에 붙는 표시 (예: SIFF2026-단편경쟁1)
  cgvTitlePattern: /SIFF\s*-?\s*20\d\d|서울독립영화제/i,

  // CGV 링크. {movNo} 자리에 CGV 영화 번호가 들어간다.
  cgvMovieUrl: 'https://cgv.co.kr/cnm/cgvChart/movieChart/{movNo}',
  cgvBookUrl: 'https://cgv.co.kr/cnm/movieBook/cinema',

  seatRefreshSec: 120, // 잔여좌석 자동 새로고침 간격(초)
  travelWarnMin: 20, // 다른 극장으로 이동할 때 이보다 여유가 적으면 경고
  matchToleranceMin: 15, // SIFF 시간표와 CGV 회차 시작 시각 허용 오차(분)
};
