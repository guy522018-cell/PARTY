# 파티큐

발로란트, 오버워치 2, 배틀그라운드, 리그 오브 레전드 파티 모집 사이트입니다.

## 실행

`npm start` 후 http://localhost:3000 에 접속합니다. `npm run check`로 JavaScript 구문을 확인할 수 있습니다.

## 공유 데이터베이스 연결

1. Supabase SQL Editor에서 `db/schema.sql`을 실행합니다.
2. 무작위 서버 키를 생성하고 그 SHA-256 해시의 16진수 문자열을 아래 SQL에 넣습니다.

   ```sql
   insert into partyqueue.settings (server_key_hash)
   values (decode('SHA256_HEX', 'hex'));
   ```

3. Vercel에 `SUPABASE_URL`, `SUPABASE_KEY`(publishable key), `PARTY_SERVER_KEY`(해시 전 원본 서버 키)를 설정합니다. 키를 저장소에 커밋하지 마세요.
4. 배포합니다. 환경 변수가 모두 비어 있으면 예시 파티를 제공하는 브라우저 저장 데모로 실행됩니다.

게스트의 파티 활동은 브라우저별로 유지됩니다. 모집은 12시간 후 자동 마감되며, 게임 ID는 파티장과 참가자에게 표시됩니다.
