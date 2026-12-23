# 폴짝 달리기

스페이스바(또는 터치)로 점프해 장애물을 피하는 게임. 모든 판의 이름과 거리가 서버에 쌓이고 1위가 화면에 표시된다.
Cloudflare Workers(서버) + D1(데이터베이스)로 동작한다.

## 내 컴퓨터에서 실행

    npm install
    npm run dev

## 처음 배포

    npx wrangler login                 # 브라우저에서 Cloudflare 로그인
    npx wrangler d1 create jump-run    # 나온 database_id를 wrangler.jsonc에 붙여넣기
    npm run db:migrate
    npm run deploy                     # 게임 주소가 출력된다

이후 수정했을 때는 `npm run deploy`만 하면 된다. 기록은 유지된다.

## 기록 관리

    npx wrangler d1 execute jump-run --remote --command "SELECT name, distance FROM runs WHERE distance IS NOT NULL ORDER BY distance DESC LIMIT 20"
    npx wrangler d1 execute jump-run --remote --command "DELETE FROM runs WHERE name = '지울 이름'"

- 로그인이 없어서 같은 이름은 같은 사람으로 본다.
- 달린 시간으로 불가능한 거리는 서버가 거절한다.
