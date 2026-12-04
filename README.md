# Music Lounge

방을 만들고 친구를 초대해 YouTube 곡을 함께 신청하고 듣는 공유 음악 라운지.

## 아키텍처

```
[참여자 브라우저]  [재생 기기(PC·모바일)]  [다른 참여자]
        └──────────── WebSocket ────────────┘
                         │
              Cloudflare Worker (Hono)      ← /api/*, 정적 파일(React SPA)
                         │
              Durable Object = 방 1개       ← 대기열·참여자·재생 상태 (내장 SQLite)
                         │
              YouTube oEmbed                ← 곡 제목 조회 (할당량 없음)
```

- **방 하나 = Durable Object 하나.** 모든 커맨드가 한 인스턴스에서 순서대로 처리돼 락이 필요 없음
- **재생 기기는 하나.** 방장이 "이 기기에서 재생"을 누른 기기(PC·모바일)에서만 소리가 남. 다른 기기는 상태만 표시
- **회원가입 없음.** 참여 시 발급한 토큰을 `localStorage`에 저장. 방장은 복구 코드로 다른 브라우저에서 권한을 이어받음
- **상태 동기화.** 클라이언트가 커맨드를 보내면 DO가 검증 후 전체 상태(스냅샷)를 모두에게 브로드캐스트
- **자동 넘김.** 재생 기기가 15초마다 재생 위치·곡 길이를 보고하고, DO는 예상 종료 시각 + 10초에 Alarm을 건다.
  재생 기기가 끊기거나 `ended` 신호를 놓쳐도 곡이 넘어가고, 일시정지·버퍼링 중에는 보고로 종료 시각이 뒤로 밀린다.
  곡 길이를 모르는 상태에서 재생 기기도 없으면 5분으로 가정한다.

## 폴더 구조

```
src/
  shared/protocol.ts       프론트·Worker 공용 타입, zod 스키마
  worker/index.ts          REST API (방 생성·참여·복구, oEmbed, WS 연결)
  worker/room.ts           RoomDurableObject (상태·커맨드 처리·브로드캐스트)
  client/
    pages/Home.tsx         방 만들기 / 참여
    pages/Room.tsx         방 화면
    components/            YouTubePlayer, RequestForm, QueueList
    hooks/useRoomSocket.ts WebSocket 연결·재연결
    hooks/useWakeLock.ts   재생 기기 화면 꺼짐 방지 (모바일)
wrangler.jsonc             Worker·Durable Object 설정
```

## 실행

```bash
npm install
npm run dev        # http://localhost:5173 (Worker·DO까지 로컬에서 함께 실행)
npm run typecheck
npm run deploy     # Cloudflare 계정 로그인 필요 (npx wrangler login)
```

`wrangler.jsonc`를 바꾸면 `npm run cf-typegen`으로 `worker-configuration.d.ts`를 다시 생성하세요.

## 모바일 재생 시 주의

- 화면이 꺼지거나 다른 앱으로 가면 YouTube iframe 재생이 멈춤 → Wake Lock으로 화면 유지
- 첫 재생은 사용자 터치가 필요 → "재생 시작" 버튼
- iOS는 스크립트로 음량 조절 불가 → 기기 버튼 사용

## 다음 단계

- [x] 재생 기기가 끊기면 DO Alarm으로 곡 길이 기준 자동 넘김
- [ ] 스킵·셔플 투표, 1인당 신청 한도
- [ ] YouTube Data API 검색 (D1 캐시, 하루 약 100회 할당량 주의)
- [ ] 없는 방 코드로 요청해도 DO 저장소가 생기지 않도록 지연 초기화
- [ ] 휴대폰 리모컨(QR), 차트, 플레이리스트 내보내기/가져오기
- [ ] 가챠·포인트, 스티커 꾸미기, 알림
