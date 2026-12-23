# Есепке көмек — іске қосу

Бұл папка GitHub Pages-та жеке бет болып ашылады: `https://www2306205-stack.github.io/matbakylau/homework/`.

## Мүмкіндіктер

- Әр оқушы мен мұғалім жеке email және құпиясөзбен кіреді. Аккаунттарды мұғалім Firebase Console-да ашады.
- Үй есебінің бөлімін, берілгенін, қиналған қадамын жазады; телефоннан сурет жүктей алады.
- Қажет болса сұрақты сыныптастарына аноним түрде көрсетеді.
- Сыныптастар түсіндіру/жауап жаза алады; мұғалім барлық сыныптың ашық сұрақтарын қарайды және көмектескенін белгілейді.
- Firebase Authentication және Firestore қажет. Құпиясөз браузерге немесе GitHub-қа жазылмайды.

## Firebase дайындау

1. Firebase Console → Authentication → Sign-in method → Email/Password қосыңыз.
2. Firestore Database қосып, [`firestore.rules`](./firestore.rules) файлын Rules бөлімінде жариялаңыз.
3. Әр оқушы және мұғалім үшін Firebase Console → Authentication → Add user арқылы email мен құпиясөз жасаңыз. UID-ін көшіріп алыңыз.
4. Firestore → `profiles` коллекциясында әр UID атымен құжат жасаңыз. Оқушы құжатына `uid` (string, UID), `name` (string), `className` (string, мысалы `8 Ә`), `role` (string: `student`) өрістерін, мұғалімге `role: teacher` және `className: Барлық сынып` қойыңыз.
5. Сайт `../js/config.js` ішіндегі Firebase конфигурациясын қолданады. Firebase Console → Authentication → Settings → Authorized domains ішінде `www2306205-stack.github.io` доменін қосыңыз.

## Firestore Security Rules

Көшіріп жариялауға дайын ережелер: [`firestore.rules`](./firestore.rules).

> Ереже сыныптан тыс аккаунттарға сұрақтар мен жауаптарды оқуға рұқсат бермейді. Мұғалімнің аккаунты мен `profiles` құжатын жасағаннан кейін ережелерді Firebase Console-ға жариялаңыз.

## Фото сақтау

Фото браузерде JPEG-ке кішірейтіліп, сұрақ құжатында сақталады. Сайт 650 КБ шамасынан асатын суретті автоматты қысуға тырысады. Firestore құжаты 1 MiB шегінде болуы керек.
