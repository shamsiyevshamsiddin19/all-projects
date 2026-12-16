/* Tillar: Ingliz, Rus, Coding — hublar + foydalanuvchi qo'shgan tillar (CRUD). */
(function () {
  'use strict';

  /* ---------- Til logolari (devicon CDN) ---------- */
  /* Logolar SERVERDA (assets/icons/tech) — CDN'ga bog'liq emas,
     shuning uchun oflaynda ham ko'rinadi va tezroq yuklanadi.
     Manba: Devicon (MIT). Yuklab olingan: 138 ta. */
  var DEVICON = 'assets/icons/tech/';
  /* Ikonka manzillarida versiya. Sabab: bu fayllar (bayroqlar, devicon SVG'lari)
     `?v=` siz so'ralardi, nginx esa ularni uzoq keshlar edi — almashtirilgan
     ikonka foydalanuvchiga yetib bormasdi (2026-08-17 da bayroqlar shu sababdan
     ko'rinmadi). Ikonka almashtirilsa SHU raqamni oshirish kifoya. */
  var ICON_V = '?v=20260819v2';
  /* Texnologiya logolari — nomdan avtomatik topiladi (Devicon).
     Taxalluslar ham bor: 'js' -> javascript, 'k8s' -> kubernetes.
     Logo yuklanmasa (404) — rangli harf plitkasi ko'rsatiladi. */
  var LANG_ICONS = {
    'aiogram': { img: DEVICON + 'aiogram-original.svg', color: '#24A1DE' },
    'aiogram3': { img: DEVICON + 'aiogram-original.svg', color: '#24A1DE' },
    'aiogram 3': { img: DEVICON + 'aiogram-original.svg', color: '#24A1DE' },
    'telegram': { img: DEVICON + 'telegram-original.svg', color: '#24A1DE' },
    'telegram bot': { img: DEVICON + 'aiogram-original.svg', color: '#24A1DE' },
    'python': { img: DEVICON + 'python-original.svg', color: '#3776AB' },
    'py': { img: DEVICON + 'python-original.svg', color: '#3776AB' },
    'javascript': { img: DEVICON + 'javascript-original.svg', color: '#F7DF1E' },
    'js': { img: DEVICON + 'javascript-original.svg', color: '#F7DF1E' },
    'typescript': { img: DEVICON + 'typescript-original.svg', color: '#3178C6' },
    'ts': { img: DEVICON + 'typescript-original.svg', color: '#3178C6' },
    'java': { img: DEVICON + 'java-original.svg', color: '#E76F00' },
    'c++': { img: DEVICON + 'cplusplus-original.svg', color: '#00599C' },
    'cpp': { img: DEVICON + 'cplusplus-original.svg', color: '#00599C' },
    'cplusplus': { img: DEVICON + 'cplusplus-original.svg', color: '#00599C' },
    'c#': { img: DEVICON + 'csharp-original.svg', color: '#68217A' },
    'csharp': { img: DEVICON + 'csharp-original.svg', color: '#68217A' },
    'c tili': { img: DEVICON + 'c-original.svg', color: '#A8B9CC' },
    'c language': { img: DEVICON + 'c-original.svg', color: '#A8B9CC' },
    'go': { img: DEVICON + 'go-original.svg', color: '#00ADD8' },
    'golang': { img: DEVICON + 'go-original.svg', color: '#00ADD8' },
    'rust': { img: DEVICON + 'rust-original.svg', color: '#DEA584' },
    'swift': { img: DEVICON + 'swift-original.svg', color: '#FA7343' },
    'kotlin': { img: DEVICON + 'kotlin-original.svg', color: '#7F52FF' },
    'dart': { img: DEVICON + 'dart-original.svg', color: '#0175C2' },
    'ruby': { img: DEVICON + 'ruby-original.svg', color: '#CC342D' },
    'php': { img: DEVICON + 'php-original.svg', color: '#777BB4' },
    'r tili': { img: DEVICON + 'r-original.svg', color: '#276DC3' },
    'rlang': { img: DEVICON + 'r-original.svg', color: '#276DC3' },
    'scala': { img: DEVICON + 'scala-original.svg', color: '#DC322F' },
    'lua': { img: DEVICON + 'lua-original.svg', color: '#2C2D72' },
    'perl': { img: DEVICON + 'perl-original.svg', color: '#39457E' },
    'matlab': { img: DEVICON + 'matlab-original.svg', color: '#E16737' },
    'haskell': { img: DEVICON + 'haskell-original.svg', color: '#5D4F85' },
    'elixir': { img: DEVICON + 'elixir-original.svg', color: '#4B275F' },
    'erlang': { img: DEVICON + 'erlang-original.svg', color: '#A90533' },
    'clojure': { img: DEVICON + 'clojure-original.svg', color: '#5881D8' },
    'julia': { img: DEVICON + 'julia-original.svg', color: '#9558B2' },
    'objective-c': { img: DEVICON + 'objectivec-original.svg', color: '#438EFF' },
    'objectivec': { img: DEVICON + 'objectivec-original.svg', color: '#438EFF' },
    'solidity': { img: DEVICON + 'solidity-original.svg', color: '#363636' },
    'fortran': { img: DEVICON + 'fortran-original.svg', color: '#734F96' },
    'groovy': { img: DEVICON + 'groovy-original.svg', color: '#4298B8' },
    'ocaml': { img: DEVICON + 'ocaml-original.svg', color: '#EC6813' },
    'crystal': { img: DEVICON + 'crystal-original.svg', color: '#000000' },
    'nix': { img: DEVICON + 'nixos-original.svg', color: '#5277C3' },
    'html': { img: DEVICON + 'html5-original.svg', color: '#E34F26' },
    'html5': { img: DEVICON + 'html5-original.svg', color: '#E34F26' },
    'css': { img: DEVICON + 'css3-original.svg', color: '#1572B6' },
    'css3': { img: DEVICON + 'css3-original.svg', color: '#1572B6' },
    'react': { img: DEVICON + 'react-original.svg', color: '#61DAFB' },
    'reactjs': { img: DEVICON + 'react-original.svg', color: '#61DAFB' },
    'react native': { img: DEVICON + 'react-original.svg', color: '#61DAFB' },
    'vue': { img: DEVICON + 'vuejs-original.svg', color: '#4FC08D' },
    'vuejs': { img: DEVICON + 'vuejs-original.svg', color: '#4FC08D' },
    'vue.js': { img: DEVICON + 'vuejs-original.svg', color: '#4FC08D' },
    'angular': { img: DEVICON + 'angularjs-original.svg', color: '#DD0031' },
    'angularjs': { img: DEVICON + 'angularjs-original.svg', color: '#DD0031' },
    'svelte': { img: DEVICON + 'svelte-original.svg', color: '#FF3E00' },
    'sveltekit': { img: DEVICON + 'svelte-original.svg', color: '#FF3E00' },
    'next': { img: DEVICON + 'nextjs-original.svg', color: '#FFFFFF' },
    'nextjs': { img: DEVICON + 'nextjs-original.svg', color: '#FFFFFF' },
    'next.js': { img: DEVICON + 'nextjs-original.svg', color: '#FFFFFF' },
    'nuxt': { img: DEVICON + 'nuxtjs-original.svg', color: '#00DC82' },
    'nuxtjs': { img: DEVICON + 'nuxtjs-original.svg', color: '#00DC82' },
    'jquery': { img: DEVICON + 'jquery-original.svg', color: '#0769AD' },
    'bootstrap': { img: DEVICON + 'bootstrap-original.svg', color: '#7952B3' },
    'tailwind': { img: DEVICON + 'tailwindcss-original.svg', color: '#06B6D4' },
    'tailwindcss': { img: DEVICON + 'tailwindcss-original.svg', color: '#06B6D4' },
    'sass': { img: DEVICON + 'sass-original.svg', color: '#CC6699' },
    'scss': { img: DEVICON + 'sass-original.svg', color: '#CC6699' },
    'webpack': { img: DEVICON + 'webpack-original.svg', color: '#8DD6F9' },
    'vite': { img: DEVICON + 'vitejs-original.svg', color: '#646CFF' },
    'vitejs': { img: DEVICON + 'vitejs-original.svg', color: '#646CFF' },
    'babel': { img: DEVICON + 'babel-original.svg', color: '#F9DC3E' },
    'redux': { img: DEVICON + 'redux-original.svg', color: '#764ABC' },
    'three.js': { img: DEVICON + 'threejs-original.svg', color: '#FFFFFF' },
    'threejs': { img: DEVICON + 'threejs-original.svg', color: '#FFFFFF' },
    'electron': { img: DEVICON + 'electron-original.svg', color: '#47848F' },
    'node': { img: DEVICON + 'nodejs-original.svg', color: '#539E43' },
    'nodejs': { img: DEVICON + 'nodejs-original.svg', color: '#539E43' },
    'node.js': { img: DEVICON + 'nodejs-original.svg', color: '#539E43' },
    'express': { img: DEVICON + 'express-original.svg', color: '#FFFFFF' },
    'expressjs': { img: DEVICON + 'express-original.svg', color: '#FFFFFF' },
    'nest': { img: DEVICON + 'nestjs-original.svg', color: '#E0234E' },
    'nestjs': { img: DEVICON + 'nestjs-original.svg', color: '#E0234E' },
    'django': { img: DEVICON + 'django-original.svg', color: '#092E20' },
    'flask': { img: DEVICON + 'flask-original.svg', color: '#FFFFFF' },
    'fastapi': { img: DEVICON + 'fastapi-original.svg', color: '#009688' },
    'laravel': { img: DEVICON + 'laravel-original.svg', color: '#FF2D20' },
    'spring': { img: DEVICON + 'spring-original.svg', color: '#6DB33F' },
    'spring boot': { img: DEVICON + 'spring-original.svg', color: '#6DB33F' },
    'rails': { img: DEVICON + 'rails-original.svg', color: '#CC0000' },
    'ruby on rails': { img: DEVICON + 'rails-original.svg', color: '#CC0000' },
    'symfony': { img: DEVICON + 'symfony-original.svg', color: '#FFFFFF' },
    '.net': { img: DEVICON + 'dot-net-original.svg', color: '#512BD4' },
    'dotnet': { img: DEVICON + 'dot-net-original.svg', color: '#512BD4' },
    'asp.net': { img: DEVICON + 'dot-net-original.svg', color: '#512BD4' },
    'graphql': { img: DEVICON + 'graphql-original.svg', color: '#E10098' },
    'socket.io': { img: DEVICON + 'socketio-original.svg', color: '#FFFFFF' },
    'socketio': { img: DEVICON + 'socketio-original.svg', color: '#FFFFFF' },
    'prisma': { img: DEVICON + 'prisma-original.svg', color: '#2D3748' },
    'deno': { img: DEVICON + 'deno-original.svg', color: '#FFFFFF' },
    'bun': { img: DEVICON + 'bun-original.svg', color: '#FBF0DF' },
    'postgres': { img: DEVICON + 'postgresql-original.svg', color: '#4169E1' },
    'postgresql': { img: DEVICON + 'postgresql-original.svg', color: '#4169E1' },
    'psql': { img: DEVICON + 'postgresql-original.svg', color: '#4169E1' },
    'mysql': { img: DEVICON + 'mysql-original.svg', color: '#4479A1' },
    'sqlite': { img: DEVICON + 'sqlite-original.svg', color: '#003B57' },
    'mongo': { img: DEVICON + 'mongodb-original.svg', color: '#47A248' },
    'mongodb': { img: DEVICON + 'mongodb-original.svg', color: '#47A248' },
    'redis': { img: DEVICON + 'redis-original.svg', color: '#DC382D' },
    'mariadb': { img: DEVICON + 'mariadb-original.svg', color: '#003545' },
    'oracle': { img: DEVICON + 'oracle-original.svg', color: '#F80000' },
    'cassandra': { img: DEVICON + 'cassandra-original.svg', color: '#1287B1' },
    'elasticsearch': { img: DEVICON + 'elasticsearch-original.svg', color: '#005571' },
    'elastic': { img: DEVICON + 'elasticsearch-original.svg', color: '#005571' },
    'neo4j': { img: DEVICON + 'neo4j-original.svg', color: '#4581C3' },
    'firebase': { img: DEVICON + 'firebase-original.svg', color: '#FFCA28' },
    'supabase': { img: DEVICON + 'supabase-original.svg', color: '#3ECF8E' },
    'sql server': { img: DEVICON + 'microsoftsqlserver-original.svg', color: '#CC2927' },
    'mssql': { img: DEVICON + 'microsoftsqlserver-original.svg', color: '#CC2927' },
    'docker': { img: DEVICON + 'docker-original.svg', color: '#2496ED' },
    'kubernetes': { img: DEVICON + 'kubernetes-original.svg', color: '#326CE5' },
    'k8s': { img: DEVICON + 'kubernetes-original.svg', color: '#326CE5' },
    'nginx': { img: DEVICON + 'nginx-original.svg', color: '#009639' },
    'apache': { img: DEVICON + 'apache-original.svg', color: '#D22128' },
    'linux': { img: DEVICON + 'linux-original.svg', color: '#FCC624' },
    'ubuntu': { img: DEVICON + 'ubuntu-original.svg', color: '#E95420' },
    'debian': { img: DEVICON + 'debian-original.svg', color: '#A81D33' },
    'bash': { img: DEVICON + 'bash-original.svg', color: '#4EAA25' },
    'shell': { img: DEVICON + 'bash-original.svg', color: '#4EAA25' },
    'git': { img: DEVICON + 'git-original.svg', color: '#F05032' },
    'github': { img: DEVICON + 'github-original.svg', color: '#FFFFFF' },
    'gitlab': { img: DEVICON + 'gitlab-original.svg', color: '#FC6D26' },
    'bitbucket': { img: DEVICON + 'bitbucket-original.svg', color: '#0052CC' },
    'jenkins': { img: DEVICON + 'jenkins-original.svg', color: '#D24939' },
    'ansible': { img: DEVICON + 'ansible-original.svg', color: '#EE0000' },
    'terraform': { img: DEVICON + 'terraform-original.svg', color: '#7B42BC' },
    'vagrant': { img: DEVICON + 'vagrant-original.svg', color: '#1868F2' },
    'aws': { img: DEVICON + 'amazonwebservices-original.svg', color: '#FF9900' },
    'amazon': { img: DEVICON + 'amazonwebservices-original.svg', color: '#FF9900' },
    'azure': { img: DEVICON + 'azure-original.svg', color: '#0078D4' },
    'gcp': { img: DEVICON + 'googlecloud-original.svg', color: '#4285F4' },
    'google cloud': { img: DEVICON + 'googlecloud-original.svg', color: '#4285F4' },
    'heroku': { img: DEVICON + 'heroku-original.svg', color: '#430098' },
    'vercel': { img: DEVICON + 'vercel-original.svg', color: '#FFFFFF' },
    'netlify': { img: DEVICON + 'netlify-original.svg', color: '#00C7B7' },
    'cloudflare': { img: DEVICON + 'cloudflare-original.svg', color: '#F38020' },
    'tensorflow': { img: DEVICON + 'tensorflow-original.svg', color: '#FF6F00' },
    'pytorch': { img: DEVICON + 'pytorch-original.svg', color: '#EE4C2C' },
    'torch': { img: DEVICON + 'pytorch-original.svg', color: '#EE4C2C' },
    'pandas': { img: DEVICON + 'pandas-original.svg', color: '#150458' },
    'numpy': { img: DEVICON + 'numpy-original.svg', color: '#013243' },
    'jupyter': { img: DEVICON + 'jupyter-original.svg', color: '#F37626' },
    'notebook': { img: DEVICON + 'jupyter-original.svg', color: '#F37626' },
    'anaconda': { img: DEVICON + 'anaconda-original.svg', color: '#44A833' },
    'conda': { img: DEVICON + 'anaconda-original.svg', color: '#44A833' },
    'keras': { img: DEVICON + 'keras-original.svg', color: '#D00000' },
    'opencv': { img: DEVICON + 'opencv-original.svg', color: '#5C3EE8' },
    'scikit-learn': { img: DEVICON + 'scikitlearn-original.svg', color: '#F7931E' },
    'sklearn': { img: DEVICON + 'scikitlearn-original.svg', color: '#F7931E' },
    'matplotlib': { img: DEVICON + 'matplotlib-original.svg', color: '#11557C' },
    'flutter': { img: DEVICON + 'flutter-original.svg', color: '#02569B' },
    'android': { img: DEVICON + 'android-original.svg', color: '#3DDC84' },
    'ios': { img: DEVICON + 'apple-original.svg', color: '#FFFFFF' },
    'apple': { img: DEVICON + 'apple-original.svg', color: '#FFFFFF' },
    'macos': { img: DEVICON + 'apple-original.svg', color: '#FFFFFF' },
    'ionic': { img: DEVICON + 'ionic-original.svg', color: '#3880FF' },
    'xamarin': { img: DEVICON + 'xamarin-original.svg', color: '#3498DB' },
    'unity': { img: DEVICON + 'unity-original.svg', color: '#FFFFFF' },
    'vs code': { img: DEVICON + 'vscode-original.svg', color: '#007ACC' },
    'vscode': { img: DEVICON + 'vscode-original.svg', color: '#007ACC' },
    'visual studio code': { img: DEVICON + 'vscode-original.svg', color: '#007ACC' },
    'intellij': { img: DEVICON + 'intellij-original.svg', color: '#000000' },
    'idea': { img: DEVICON + 'intellij-original.svg', color: '#000000' },
    'pycharm': { img: DEVICON + 'pycharm-original.svg', color: '#21D789' },
    'webstorm': { img: DEVICON + 'webstorm-original.svg', color: '#00CDD7' },
    'vim': { img: DEVICON + 'vim-original.svg', color: '#019733' },
    'neovim': { img: DEVICON + 'neovim-original.svg', color: '#57A143' },
    'nvim': { img: DEVICON + 'neovim-original.svg', color: '#57A143' },
    'figma': { img: DEVICON + 'figma-original.svg', color: '#F24E1E' },
    'photoshop': { img: DEVICON + 'photoshop-original.svg', color: '#31A8FF' },
    'illustrator': { img: DEVICON + 'illustrator-original.svg', color: '#FF9A00' },
    'blender': { img: DEVICON + 'blender-original.svg', color: '#E87D0D' },
    'postman': { img: DEVICON + 'postman-original.svg', color: '#FF6C37' },
    'jira': { img: DEVICON + 'jira-original.svg', color: '#0052CC' },
    'slack': { img: DEVICON + 'slack-original.svg', color: '#4A154B' },
    'trello': { img: DEVICON + 'trello-original.svg', color: '#0052CC' },
    'npm': { img: DEVICON + 'npm-original.svg', color: '#CB3837' },
    'yarn': { img: DEVICON + 'yarn-original.svg', color: '#2C8EBB' },
    'markdown': { img: DEVICON + 'markdown-original.svg', color: '#FFFFFF' },
    'md': { img: DEVICON + 'markdown-original.svg', color: '#FFFFFF' },
    'jest': { img: DEVICON + 'jest-original.svg', color: '#C21325' },
    'mocha': { img: DEVICON + 'mocha-original.svg', color: '#8D6748' },
    'selenium': { img: DEVICON + 'selenium-original.svg', color: '#43B02A' },
    'windows': { img: DEVICON + 'windows11-original.svg', color: '#0078D4' },
  };

  /* Rang palitrasi (ikonka topilmasa, harf + rang) */
  var PALETTE = ['#3B82F6','#EF4444','#10B981','#F59E0B','#8B5CF6','#EC4899','#06B6D4','#F97316','#14B8A6','#6366F1'];
  function hashColor(s) { var h = 0; for(var i=0;i<s.length;i++) h = s.charCodeAt(i) + ((h<<5)-h); return PALETTE[Math.abs(h)%PALETTE.length]; }

  function findIcon(name) {
    var low = (name || '').toLowerCase().trim();
    if (!low) return null;
    if (LANG_ICONS[low]) return LANG_ICONS[low];

    /* Qisman moslik. MUHIM: kalitlar UZUNLIGI bo'yicha kamayish tartibida
       tekshiriladi va so'z chegarasi talab qilinadi — aks holda qisqa
       kalitlar ('c', 'r', 'go') deyarli har qanday nomga mos kelib,
       noto'g'ri logo chiqarardi (masalan "Scala" -> 'c'). */
    var keys = Object.keys(LANG_ICONS).sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var re = new RegExp('(^|[^a-z0-9+#.])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9+#.])');
      if (re.test(low)) return LANG_ICONS[k];
    }
    return null;
  }


  function iconHtml(name, size) {
    var s = size || 28;
    var fs = Math.round(s * 0.5);
    var rad = Math.max(6, Math.round(s * 0.28));
    var ic = findIcon(name);
    var harf = App.esc((name || '?').charAt(0).toUpperCase());
    if (ic) {
      return '<img src="' + ic.img + ICON_V + '" style="width:' + s + 'px;height:' + s + 'px" onerror="this.style.display=\'none\';this.nextSibling.style.display=\'flex\'">' +
        '<span style="display:none;width:' + s + 'px;height:' + s + 'px;border-radius:' + rad + 'px;background:' + ic.color + ';color:#fff;font-weight:700;font-size:' + fs + 'px;align-items:center;justify-content:center">' + harf + '</span>';
    }
    var c = hashColor(name || '');
    return '<span style="width:' + s + 'px;height:' + s + 'px;border-radius:' + rad + 'px;background:' + c + ';color:#fff;font-weight:700;font-size:' + fs + 'px;display:inline-flex;align-items:center;justify-content:center">' + harf + '</span>';
  }

  /* Logo aniqlash boshqa modullarga ham kerak (masalan Testlar bo'limi —
     fan/baza nomidan logo). Bitta nusxada qoladi: ~190 talik LANG_ICONS
     jadvali faqat shu yerda. */
  window.TechIcon = { find: findIcon, html: iconHtml, color: hashColor };

  var LEARN_COURSES = [
    { name: 'Python', icon: 'python-original.svg', match: /^python(?:\b|3)/i,
      route: { lang: 'coding', folder: '02. Python Asoslari & Muhit' } },
    { name: 'Django', icon: 'django-original.svg', match: /^django\b/i,
      whiteBadge: true, route: { lang: 'lang_1785561197511' } },
    { name: 'Linux', icon: 'linux-original.svg', match: /^linux\b/i, inProgramming: true,
      route: { lang: 'lang_1785566000100' } },
    { name: 'FastAPI', icon: 'fastapi-original.svg', match: /^fast\s*api\b/i, inProgramming: true,
      route: { lang: 'lang_1785561208734' } },
    { name: 'PostgreSQL', icon: 'postgresql-original.svg', match: /^(?:postgres(?:ql)?|psql)\b/i, inProgramming: true,
      route: { lang: 'lang_1785560743374' } },
    { name: 'Git && GitHub', icon: 'git-original.svg', match: /^git(?:\b|hub\b)/i, inProgramming: true, customId: 'lang_1785565699312',
      route: { lang: 'coding', folder: '03. Versiyalar Nazorati (Git)' } },
    { name: 'Docker', icon: 'docker-original.svg', match: /^docker\b/i, inProgramming: true,
      route: { lang: 'lang_1785562058041' } }
  ];

  function learnCourses() {
    var courses = [];
    try {
      var saved = JSON.parse(localStorage.getItem('custom_langs') || '[]');
      if (Array.isArray(saved)) {
        courses = saved.filter(function (item) {
          return item && typeof item.id === 'string' && typeof item.name === 'string';
        });
      }
    } catch (e) {}

    return LEARN_COURSES.map(function (entry) {
      var found = courses.find(function (course) { return course.id === (entry.customId || entry.route.lang); }) ||
        courses.find(function (course) { return entry.match.test(course.name.trim()); });
      return Object.assign({}, entry, { route: found ? { lang: found.id } : entry.route });
    });
  }

  function programmingCourses() {
    return learnCourses().filter(function (course) { return course.inProgramming; });
  }

  window.LearnCourses = {
    programming: programmingCourses,
    restoreButton: restoreButton,
    skills: function (lang) { return LANGUAGE_SKILLS[lang]; },
    inProgramming: function (lang) {
      return programmingCourses().some(function (course) {
        return course.route.lang === lang && !course.route.folder;
      });
    },
    programmingCards: function () {
      return '<div class="chat-list">' + programmingCourses().map(featuredCard).join('') + '</div>';
    },
    programmingFolders: function () {
      return programmingCourses().filter(function (course) {
        return course.route.lang === 'coding' && course.route.folder;
      }).map(function (course) { return course.route.folder; });
    }
  };

  /* ---------- Tillar sahifasi ---------- */
  App.view('languages', {
    nav: 'languages',
    render: function (page) {
      var canManage = !(window.Auth && Auth.isReadOnly && Auth.isReadOnly());
      var programming = canManage
        ? langCard('grammar', 'assets/icons/tech/vscode-original.svg', 'Dasturlash',
          'Mavzular va boshqa darsliklar', { lang: 'coding' }) +
          learnCourses().filter(function (course) { return !course.inProgramming; }).map(featuredCard).join('')
        : '';

      page.innerHTML =
        '<div class="topbar" style="margin:-16px 0 12px"><h1>Learn</h1>' + restoreButton('hub:') +
        '</div><div class="chat-list learn-hub">' +
        langCard('russian', 'assets/icons/tech/flag-ru.png', 'Rus tili', 'Grammatika, lug‘at, o‘qish va tinglash') +
        langCard('english', 'assets/icons/tech/flag-gb.png', 'Ingliz tili', 'Listening, Reading, Grammar, Vocabulary') +
        programming + '</div>';
      App.icons(page);
    }
  });

  var LEARN_ROW_KEY = 'learn_shortcuts_v1';

  function shortcuts() {
    try { return JSON.parse(localStorage.getItem(LEARN_ROW_KEY)) || {}; } catch (e) { return {}; }
  }

  function saveShortcut(a, next) {
    var rows = shortcuts();
    rows[a.key] = next;
    localStorage.setItem(LEARN_ROW_KEY, JSON.stringify(rows));
    App.reload();
  }

  function shortcutHold(key, name) {
    return App.learnHold('learnShortcutMenu', { key: key, name: name });
  }

  function restoreButton(prefix) {
    var rows = shortcuts();
    if (!Object.keys(rows).some(function (key) {
      return key.startsWith(prefix) && rows[key].hidden;
    })) return '';
    return '<button class="icon-btn ghost" style="margin-left:auto" aria-label="Yashirilgan qatorlar" ' +
      'title="Yashirilgan qatorlar" data-act="learnShortcutRestore" data-arg=\'' + App.arg({ prefix: prefix }) +
      '\'><span data-icon="refresh" data-icon-size="19"></span></button>';
  }

  App.actions.learnShortcutMenu = function (a) {
    App.sheet(App.learnActionRow('Tahrirlash', 'edit', 'learnShortcutRename', a) +
      App.learnActionRow('Ro‘yxatdan olib tashlash', 'trash', 'learnShortcutHide', a, true),
      { title: a.name, cls: 'learn-actions' });
  };
  App.actions.learnShortcutRename = function (a) {
    App.prompt({ title: 'Tahrirlash', label: 'Yangi nom', value: a.name, ok: 'Saqlash' }, function (name) {
      saveShortcut(a, { name: name });
    });
  };
  App.actions.learnShortcutHide = function (a) {
    App.confirm('“' + a.name + '” Learn ro‘yxatidan olib tashlansinmi?', function () {
      saveShortcut(a, { name: a.name, hidden: true });
    }, { danger: true, yes: 'Olib tashlash' });
  };
  App.actions.learnShortcutRestore = function (a) {
    var rows = shortcuts();
    var html = Object.keys(rows).filter(function (key) {
      return key.startsWith(a.prefix) && rows[key].hidden;
    }).map(function (key) {
      return App.learnActionRow(rows[key].name, 'refresh', 'learnShortcutShow', { key: key });
    }).join('');
    if (html) App.sheet(html, { title: 'Yashirilgan qatorlar', cls: 'learn-actions' });
  };
  App.actions.learnShortcutShow = function (a) {
    App.closeSheet();
    saveShortcut(a, { name: shortcuts()[a.key].name });
  };

  function featuredCard(course) {
    return langCard('grammar', DEVICON + course.icon, course.name, 'Darslikni ochish', course.route,
      course.whiteBadge, (course.inProgramming ? 'coding:' : 'hub:') + course.icon);
  }

  /* Built-in tillar uchun karta (data-icon yoki URL rasm bilan) */
  /* Learn hub kartalari ham ko'nikma ro'yxati bilan BIR XIL Telegram-chat
     uslubida (`.chat-*`) — chapda dumaloq rasm, o'ngda nom + izoh. */
  function langCard(v, ic, n, s, params, whiteBadge, key) {
    key = key || 'hub:' + v;
    var entry = shortcuts()[key];
    if (entry && entry.hidden) return '';
    if (entry) n = entry.name;
    // Rasmmi yoki chiziqli ikonami — KENGAYTMA bo'yicha aniqlanadi.
    // Ilgari 'http' bilan boshlanishiga qaralardi; logolar serverga
    // ko'chirilgach ular lokal yo'lga aylandi va bu tekshiruv buzilardi.
    var iconHtml = /\.(svg|png|jpe?g|webp)$/i.test(ic)
      ? '<img src="' + ic + ICON_V + '" alt="">'
      : '<span class="chat-av-ic" data-icon="' + ic + '" data-icon-size="22"></span>';

    return '<button class="chat-row"' + shortcutHold(key, n) + ' data-act="go" data-arg=\'' + App.arg({ v: v, p: params || {} }) + '\'>' +
      '<span class="chat-av"' + (whiteBadge ? ' style="background:#fff"' : '') + '>' + iconHtml + '</span>' +
      '<span class="chat-main">' +
        '<span class="chat-title">' + App.esc(n) + '</span>' +
        '<span class="chat-sub">' + App.esc(s) + '</span>' +
      '</span>' +
      '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16"></span></button>';
  }

  /* ---------- CRUD ---------- */
  /* MANAGE (sheet: Rename + Delete) */
  App.actions.langManage = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    var html =
      '<button class="list-row" data-act="langRename" data-arg=\'' + App.arg(a) + '\'>' +
      '<span class="li-ic" data-icon="edit" data-icon-size="15"></span>' +
      '<div class="li-main"><div class="li-title">Nomini o\'zgartirish</div></div></button>' +
      '<button class="list-row" data-act="langDelete" data-arg=\'' + App.arg(a) + '\' style="color:var(--danger)">' +
      '<span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="trash" data-icon-size="15"></span>' +
      '<div class="li-main"><div class="li-title" style="color:var(--danger)">O\'chirish</div></div></button>';
    App.sheet(html, { title: a.name });
  };

  /* UPDATE (Rename) */
  App.actions.langRename = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.closeSheet();
    App.prompt({ title: 'Nomini o\'zgartirish', label: 'Yangi nom', value: a.name, ok: 'Saqlash' }, function (name) {
      if (!name || !name.trim()) return;
      name = name.trim();
      try {
        var arr = JSON.parse(localStorage.getItem('custom_langs') || '[]');
        var exists = arr.some(function(x) { return x.id !== a.id && x.name.toLowerCase() === name.toLowerCase(); });
        if (exists) { App.toast('⚠️ "' + name + '" allaqachon mavjud'); return; }
        arr = arr.map(function(x) {
          if (x.id === a.id) x.name = name;
          return x;
        });
        localStorage.setItem('custom_langs', JSON.stringify(arr));
        App.reload();
      } catch(e){}
    });
  };

  /* DELETE */
  App.actions.langDelete = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.closeSheet();
    App.confirm('"' + a.name + '" va uning barcha mavzulari o\'chiriladi.', function () {
      try {
        var arr = JSON.parse(localStorage.getItem('custom_langs') || '[]');
        arr = arr.filter(function(x) { return x.id !== a.id; });
        localStorage.setItem('custom_langs', JSON.stringify(arr));
      } catch(e){}
      // Serverdan ham mavzularni o'chirish (agar API mavjud bo'lsa)
      try {
        App.call('delete_lang_topics', { lang: a.id }).catch(function(){});
      } catch(e){}
      App.reload();
    }, { danger: true, yes: 'O\'chirish' });
  };

  /* ---------- Yordamchi funksiyalar ---------- */
  function header(title, back, right) {
    return '<div class="topbar" style="margin:-16px -15px 12px">' +
      (back ? '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: back }) + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' : '') +
      '<h1>' + App.esc(title) + '</h1>' + (right || '') + '</div>';
  }

  /* Ko'nikma qatorlari Telegram chat ro'yxati uslubida: chapda dumaloq
     rasm, o'ngda nom + qisqa izoh. Rasmlar `assets/img/skills/` da
     LOKAL turadi (oflaynda ham ko'rinsin va tashqi xostga bog'lanib
     qolmasin) — `sk.img` fayl nomining o'zagi. */
  function skillList(page, title, back, skills, scope) {
    var rows = shortcuts();
    page.innerHTML = header(title, back, restoreButton(scope)) +
      '<div class="chat-list">' + skills.map(function (sk) {
        var key = scope + sk.img;
        var entry = rows[key];
        if (entry && entry.hidden) return '';
        var name = entry ? entry.name : sk.n;
        var soon = !sk.ready;
        var act = soon
          ? 'data-act="skillSoon" data-arg=\'' + App.arg({ n: sk.n }) + '\''
          : 'data-act="go" data-arg=\'' + App.arg({ v: sk.v, p: sk.p || {} }) + '\'';
        var imgFile = sk.photo || (sk.img ? sk.img + '.jpg' : '');
        return '<button class="chat-row"' + shortcutHold(key, name) + ' ' + act + '>' +
          '<span class="chat-av">' +
            (imgFile
              ? '<img src="assets/img/skills/' + imgFile + '?v=20261216c" alt="" loading="lazy">'
              : '<span class="chat-av-ic" data-icon="' + sk.ic + '" data-icon-size="22"></span>') +
          '</span>' +
          '<span class="chat-main">' +
            '<span class="chat-title">' + App.esc(name) + '</span>' +
            '<span class="chat-sub">' + App.esc(soon ? 'Tez orada' : (sk.d || '')) + '</span>' +
          '</span>' +
          (soon
            ? '<span class="chip-btn" style="pointer-events:none;padding:4px 10px;font-size:11px">Tez orada</span>'
            : '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16"></span>') +
          '</button>';
      }).join('') + '</div>';
    App.icons(page);
  }

  App.actions.skillSoon = function (a) {
    App.toast('\u201c' + a.n + '\u201d tez orada tayyor bo\'ladi');
  };

  /* Ilgari "Tez orada" bo'lgan bo'limlar endi MATERIALLAR kutubxonasi
     (library.js): ichma-ich papka + .md yuklash. Test/o'yin yo'q \u2014 bu
     bo'limlarga foydalanuvchi materiallarini o'zi taxlab yuklaydi. */
  var LANGUAGE_SKILLS = {
    english: [
    { n: 'Listening', ic: 'headphones', img: 'listening', photo: 'en-listening.svg', d: 'YouTube diktanti — eshitib yozish', ready: true, v: 'video_dictation', p: { lang: 'english' } },
    { n: 'Reading', ic: 'book', img: 'reading', photo: 'en-reading.svg', d: 'Matn o\'qish — so\'z va gap tarjimasi bilan', ready: true, v: 'library', p: { sec: 'en_reading' } },
    { n: 'Grammar', ic: 'edit', img: 'grammar', photo: 'en-grammar.svg', d: 'Qoidalar, testlar va o\'yinlar', ready: true, v: 'grammar', p: { lang: 'english' } },
    { n: 'Vocabulary', ic: 'list', img: 'vocabulary', photo: 'en-vocabulary.svg', d: 'Lug\'at, flashcard va takrorlash', ready: true, v: 'vocab', p: { lang: 'english' } },
    { n: 'Writing', ic: 'edit', img: 'writing', photo: 'en-writing.svg', d: 'Spelling — raqam, harf, ism eshitib yozish', ready: true, v: 'listening_practice', p: { lang: 'english' } },
    { n: 'Speaking', ic: 'mic', img: 'speaking', photo: 'en-speaking.svg', d: 'Gapirish uchun material va iboralar', ready: true, v: 'library', p: { sec: 'en_speaking' } },
    { n: 'Shadowing', ic: 'refresh', img: 'shadowing', photo: 'en-shadowing.svg', d: 'Diktordan keyin takrorlash', ready: true, v: 'video_dictation', p: { lang: 'english', mode: 'shadowing' } }
  ],
    russian: [
    { n: '\u0413\u0440\u0430\u043c\u043c\u0430\u0442\u0438\u043a\u0430', ic: 'edit', img: 'grammar', photo: 'ru-grammar.svg', d: '\u041f\u0440\u0430\u0432\u0438\u043b\u0430, \u0442\u0435\u0441\u0442\u044b \u0438 \u0438\u0433\u0440\u044b', ready: true, v: 'grammar', p: { lang: 'russian' } },
    { n: '\u0421\u043b\u043e\u0432\u0430\u0440\u044c', ic: 'list', img: 'vocabulary', photo: 'ru-vocabulary.svg', d: '\u0421\u043b\u043e\u0432\u0430, \u043a\u0430\u0440\u0442\u043e\u0447\u043a\u0438 \u0438 \u043f\u043e\u0432\u0442\u043e\u0440\u0435\u043d\u0438\u0435', ready: true, v: 'vocab', p: { lang: 'russian' } },
    { n: '\u0427\u0442\u0435\u043d\u0438\u0435', ic: 'book', img: 'reading', photo: 'ru-reading.svg', d: '\u0422\u0435\u043a\u0441\u0442 \u0441 \u043f\u0435\u0440\u0435\u0432\u043e\u0434\u043e\u043c \u0441\u043b\u043e\u0432 \u0438 \u043f\u0440\u0435\u0434\u043b\u043e\u0436\u0435\u043d\u0438\u0439', ready: true, v: 'library', p: { sec: 'ru_reading' } },
    { n: '\u0410\u0443\u0434\u0438\u0440\u043e\u0432\u0430\u043d\u0438\u0435', ic: 'headphones', img: 'listening', photo: 'ru-listening.svg', d: 'YouTube \u0434\u0438\u043a\u0442\u0430\u043d\u0442 \u2014 \u043f\u0440\u043e\u0441\u043b\u0443\u0448\u0438\u0432\u0430\u043d\u0438\u0435 \u0438 \u0437\u0430\u043f\u0438\u0441\u044c', ready: true, v: 'video_dictation', p: { lang: 'russian' } },
    { n: '\u0413\u043e\u0432\u043e\u0440\u0435\u043d\u0438\u0435', ic: 'mic', img: 'speaking', photo: 'ru-speaking.svg', d: '\u041c\u0430\u0442\u0435\u0440\u0438\u0430\u043b\u044b \u0438 \u0444\u0440\u0430\u0437\u044b \u0434\u043b\u044f \u0440\u0435\u0447\u0438', ready: true, v: 'library', p: { sec: 'ru_speaking' } },
    { n: '\u041f\u0438\u0441\u044c\u043c\u043e', ic: 'edit', img: 'writing', photo: 'ru-writing.svg', d: '\u041f\u0440\u0430\u0432\u043e\u043f\u0438\u0441\u0430\u043d\u0438\u0435 \u0438 \u0434\u0438\u043a\u0442\u0430\u043d\u0442 \u043d\u0430 \u0441\u043b\u0443\u0445', ready: true, v: 'listening_practice', p: { lang: 'russian' } },
    { n: '\u0428\u044d\u0434\u043e\u0443\u0438\u043d\u0433', ic: 'refresh', img: 'shadowing', photo: 'ru-shadowing.svg', d: '\u041f\u043e\u0432\u0442\u043e\u0440\u0435\u043d\u0438\u0435 \u0432\u0441\u043b\u0435\u0434 \u0437\u0430 \u0434\u0438\u043a\u0442\u043e\u0440\u043e\u043c', ready: true, v: 'video_dictation', p: { lang: 'russian', mode: 'shadowing' } }
  ]
  };

  App.view('english', {
    nav: 'languages',
    render: function (page) {
      skillList(page, 'Ingliz tili', 'languages', LANGUAGE_SKILLS.english, 'english:');
    }
  });

  App.view('russian', {
    nav: 'languages',
    render: function (page) {
      /* Rus tili bo'limida NOMLAR VA IZOHLAR ham ruscha (foydalanuvchi so'rovi) \u2014
         til muhitiga to'liq kirish uchun. Ingliz bo'limi o'zbekcha izohda qoladi. */
      skillList(page, '\u0420\u0443\u0441\u0441\u043a\u0438\u0439 \u044f\u0437\u044b\u043a', 'languages', LANGUAGE_SKILLS.russian, 'russian:');
    }
  });
})();
