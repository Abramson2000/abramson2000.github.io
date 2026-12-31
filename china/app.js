(() => {
  const data = window.APP_DATA;
  const state = {
    section: 'guide',
    selectedProvince: 'YN',
    currentBook: null,
    drawerOpen: false,
    visited: loadVisited(),
    aiBusy: false
  };

  const icons = {
    guide: `<img class="nav-ic" src="assets/icons/menu/guide.svg" alt="" width="28" height="28">`,
    library: `<img class="nav-ic" src="assets/icons/menu/library.svg" alt="" width="28" height="28">`,
    tea: `<img class="nav-ic" src="assets/icons/menu/tea.svg" alt="" width="28" height="28">`,
    plane: `<img class="nav-ic" src="assets/icons/menu/trips.svg" alt="" width="28" height="28">`,
    help: `<img class="nav-ic" src="assets/icons/menu/reference.svg" alt="" width="28" height="28">`,
    myth: `<img class="nav-ic" src="assets/icons/menu/myth.svg" alt="" width="28" height="28">`,
    chevron: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`,
    star: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3 1.1-6.5L2.7 9.4l6.5-.9z"/></svg>`,
    bookStack: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.5 12 3l9 3.5L12 10z"/><path d="M3 12l9 3.5 9-3.5"/><path d="M3 17.5 12 21l9-3.5"/></svg>`,
    picture: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-4.5-4.5L8 19"/></svg>`
  };

  function loadVisited(){
    try {
      const stored = JSON.parse(localStorage.getItem('my-china-visited-v2') || 'null');
      if(Array.isArray(stored)) return stored;
    } catch(e){}
    return [...data.visitedDefaults];
  }
  function saveVisited(){ localStorage.setItem('my-china-visited-v2', JSON.stringify(state.visited)); }
  function isVisited(id){ return state.visited.includes(id); }
  function provinceById(id){ return data.provinces.find(p => p.id === id); }
  function esc(str){ return String(str || '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s])); }
  function sourceName(){ return data.menu.find(m => m.id === state.section)?.title || 'Мой Китай'; }

  function regionStatus(province){
    if(isVisited(province.id)) return 'visited';
    return province.status === 'plan' ? 'plan' : 'neutral';
  }

  function makeFavoriteButton(item){
    const active = window.Favorites.has(item.id);
    return `<button class="fav-btn ${active ? 'active' : ''}" data-fav='${JSON.stringify(item).replace(/'/g, '&apos;')}' aria-label="Избранное">${icons.star}</button>`;
  }

  function renderNav(){
    const nav = document.getElementById('nav');
    nav.innerHTML = data.menu.map(item => `
      <a class="nav-item ${state.section === item.id ? 'active' : ''}" href="${item.href || ('?section=' + item.id)}" ${state.section === item.id ? 'aria-current="page"' : ''}>
        <span class="nav-icon">${icons[item.icon]}</span><span>${item.title}</span>
      </a>`).join('');
  }

  function pageChrome(title, subtitle, content, side){
    return `
      <section class="hero-copy ${state.section === 'library' ? 'library-copy' : ''}">
        <h1>${title}</h1>
        <p>${subtitle}</p>
        <div class="hero-underline"></div>
      </section>
      <section class="content-layout ${side ? '' : 'single'}">
        <div class="content-main">${content}</div>
        ${side ? `<div class="content-side">${side}</div>` : ''}
      </section>
    `;
  }

  const placeTopics = {
  "Пекин": 108,
  "Сиань": 112,
  "Лоян": 116,
  "Нанкин": 119,
  "Ханчжоу": 124,
  "Шанхай": 130,
  "Гуанчжоу": 133,
  "Шэньчжэнь": 136,
  "Куньмин": 138,
  "Сучжоу": 141,
  "Циндао": 144,
  "Лхаса": 146,
  "Гонконг": 149,
  "Макао": 151,
  "Тайбэй": 153,
  "Запретный город": 156,
  "Храм Неба": 162,
  "Летний дворец": 164,
  "Терракотовая армия": 169,
  "Могаоку": 171,
  "Лицзян": 173,
  "Пинъяо": 175,
  "Западное озеро": 180,
  "Гуйлинь": 182,
  "Улинъюань": 184,
  "Потала": 190,
  "Тайшань": 195,
  "Хуаншань": 201,
  "Лушань": 205,
  "Озеро Цинхай": 97
};
  const regionPictures = {
  "BJ": [
    "books/geography-images/ed73eafe1d52b8172e70.webp",
    "Павильон Тайхэдянь в Гугуне",
    156
  ],
  "SN": [
    "books/geography-images/c55486a950acbe6f1b82.webp",
    "Первый раскоп терракотового войска",
    169
  ],
  "HA": [
    "books/geography-images/311a1bd859d489e43b29.webp",
    "Вход в храм Белой лошади",
    116
  ],
  "JS": [
    "books/geography-images/1299db863b76cad69def.webp",
    "Канал и старые дома Сучжоу",
    141
  ],
  "ZJ": [
    "books/geography-images/78fd7583c3a603a35754.webp",
    "Ивы и павильон на озере Сиху",
    180
  ],
  "SH": [
    "books/geography-images/2d2539b2b4b2ea7b69f3.webp",
    "Телебашня «Жемчужина Востока» в Шанхае",
    130
  ],
  "GD": [
    "books/geography-images/ed0cbfdbe59841f811a7.webp",
    "Панорама Гуанчжоу",
    133
  ],
  "YN": [
    "books/geography-images/6bb7630f8ec8c291bea8.webp",
    "Канал в древнем Лицзяне",
    173
  ],
  "SD": [
    "books/geography-images/a409b83b7d640f6f7fe2.webp",
    "Надпись «Первая из пяти священных гор»",
    195
  ],
  "XZ": [
    "books/geography-images/e23eb3988acf5585af9a.webp",
    "Дворец Потала на холме",
    190
  ],
  "HK": [
    "books/geography-images/d444f90b44b0f04ee2a6.webp",
    "Подсвеченный мост в Гонконге",
    149
  ],
  "MO": [
    "books/geography-images/295d59b4a775a912bde8.webp",
    "Фасад собора Святого Павла в Макао",
    151
  ],
  "TW": [
    "books/geography-images/e5ab3747df820169b165.webp",
    "Городской парк Тайбэя",
    153
  ],
  "GS": [
    "books/geography-images/0a9923db04287c18e46d.webp",
    "Фасад пещерного комплекса Могао",
    171
  ],
  "SX": [
    "books/geography-images/e1c88427c3bac14232a7.webp",
    "Стены и башни Пинъяо",
    175
  ],
  "GX": [
    "books/geography-images/39be52c5b03e96d40806.webp",
    "Карстовые пики Яншо на закате",
    182
  ],
  "HN": [
    "books/geography-images/7b898a9102c728f54154.webp",
    "Лесистые скалы Чжанцзяцзе",
    184
  ],
  "AH": [
    "books/geography-images/331fc2883ccf5e3d2b7d.webp",
    "Сосна на гранитном уступе Хуаншаня",
    201
  ],
  "JX": [
    "books/geography-images/464c71d83c224163d4ed.webp",
    "Водопад Саньдецюань",
    205
  ],
  "QH": [
    "books/geography-images/4a16889bdb8d88d4f0d5.webp",
    "Водоплавающая птица",
    97
  ]
};
  function placeLinks(names){
    return names.map(name => placeTopics[name] ? `<a href="books/geography.html#p${placeTopics[name]}">${esc(name)}</a>` : esc(name)).join(' · ');
  }
  const geographyTopics = {"XZ":[[56,"Гималайские горы"],[64,"Горы Куньлунь"],[66,"Цинхай-Тибетское нагорье"],[86,"Река Чанцзян (Янцзы)"],[91,"Река Ялуцзанбуцзян (Брахмапутра)"],[146,"Лхаса"],[190,"Дворец Потала (Тибет)"]],"SN":[[58,"Горы Циньлинь"],[70,"Лессовое нагорье (нагорье Хуанту)"],[88,"Река Хуанхэ (река Желтая)"],[112,"Сиань"],[159,"Великая Китайская стена"],[169,"Терракотовая армия (Шэньси)"]],"GS":[[58,"Горы Циньлинь"],[70,"Лессовое нагорье (нагорье Хуанту)"],[88,"Река Хуанхэ (река Желтая)"],[159,"Великая Китайская стена"],[171,"Пещеры Могао (Ганьсу)"]],"HA":[[58,"Горы Циньлинь"],[76,"Северо-китайская равнина"],[88,"Река Хуанхэ (река Желтая)"],[116,"Лоян"],[122,"Кайфэн"],[127,"Анъян"],[198,"Гора Суншань (Хэнань)"]],"JL":[[60,"Горы Чанбайшань"],[74,"Северо-восточная равнина"]],"XJ":[[62,"Горы Тяньшань"],[64,"Горы Куньлунь"],[80,"Таримская впадина"],[82,"Джунгарская впадина"]],"QH":[[64,"Горы Куньлунь"],[66,"Цинхай-Тибетское нагорье"],[83,"Чайтамская впадина"],[86,"Река Чанцзян (Янцзы)"],[88,"Река Хуанхэ (река Желтая)"],[97,"Озеро Цинхай"]],"NM":[[68,"Нагорье Внутренней Монголии"],[88,"Река Хуанхэ (река Желтая)"],[159,"Великая Китайская стена"]],"SX":[[70,"Лессовое нагорье (нагорье Хуанту)"],[88,"Река Хуанхэ (река Желтая)"],[159,"Великая Китайская стена"],[175,"Древний город Пинъяо (Шаньси)"],[210,"Гора Утайшань (Шаньси)"]],"NX":[[70,"Лессовое нагорье (нагорье Хуанту)"],[88,"Река Хуанхэ (река Желтая)"],[159,"Великая Китайская стена"]],"YN":[[72,"Юньнань-Гуйчжоуское нагорье"],[86,"Река Чанцзян (Янцзы)"],[138,"Куньмин"],[173,"Древний город Лицзян (Юньнань)"]],"GZ":[[72,"Юньнань-Гуйчжоуское нагорье"]],"HL":[[74,"Северо-восточная равнина"]],"LN":[[74,"Северо-восточная равнина"],[145,"Далянь"],[159,"Великая Китайская стена"]],"HE":[[76,"Северо-китайская равнина"],[93,"Великий канал (Бэйцзин-Ханчжоуский канал)"],[159,"Великая Китайская стена"],[166,"Горная резиденция Чэндэ (Хэбэй)"]],"SD":[[76,"Северо-китайская равнина"],[88,"Река Хуанхэ (река Желтая)"],[93,"Великий канал (Бэйцзин-Ханчжоуский канал)"],[144,"Циндао"],[192,"Цюйфу (Шаньдун)"],[195,"Гора Тайшань (Шаньдун)"]],"BJ":[[76,"Северо-китайская равнина"],[93,"Великий канал (Бэйцзин-Ханчжоуский канал)"],[108,"Пекин"],[156,"Запретный город (Пекин)"],[159,"Великая Китайская стена"],[162,"Храм Неба (Пекин)"],[164,"Летний дворец (Пекин)"],[168,"Гробницы императоров Мин (Пекин)"]],"TJ":[[76,"Северо-китайская равнина"],[93,"Великий канал (Бэйцзин-Ханчжоуский канал)"],[159,"Великая Китайская стена"]],"HB":[[78,"Равнина среднего и нижнего течения Янцзы"],[86,"Река Чанцзян (Янцзы)"],[209,"Горы Уданшань (Хубэй)"]],"HN":[[78,"Равнина среднего и нижнего течения Янцзы"],[86,"Река Чанцзян (Янцзы)"],[95,"Озеро Дунтинху"],[184,"Улинъюань (Хунань)"]],"JX":[[78,"Равнина среднего и нижнего течения Янцзы"],[86,"Река Чанцзян (Янцзы)"],[94,"Озеро Поянху"],[205,"Гора Лушань (Цзянси)"],[207,"Горы Уишань (Фуцзянь, Цзянси)"]],"AH":[[78,"Равнина среднего и нижнего течения Янцзы"],[86,"Река Чанцзян (Янцзы)"],[177,"Древние деревни южного Аньхоя (Аньхой)"],[201,"Горы Хуаншань (Аньхой)"],[217,"Гора Цзюхуашань (Аньхой)"]],"JS":[[78,"Равнина среднего и нижнего течения Янцзы"],[86,"Река Чанцзян (Янцзы)"],[93,"Великий канал (Бэйцзин-Ханчжоуский канал)"],[96,"Озеро Тайху"],[119,"Нанкин"],[141,"Сучжоу"]],"ZJ":[[78,"Равнина среднего и нижнего течения Янцзы"],[93,"Великий канал (Бэйцзин-Ханчжоуский канал)"],[96,"Озеро Тайху"],[124,"Ханчжоу"],[180,"Западное озеро (Сиху) (Чжэцзян)"],[215,"Гора Путошань (Чжэцзян)"]],"SH":[[78,"Равнина среднего и нижнего течения Янцзы"],[86,"Река Чанцзян (Янцзы)"],[130,"Шанхай"]],"SC":[[84,"Сычуаньская впадина"],[86,"Река Чанцзян (Янцзы)"],[88,"Река Хуанхэ (река Желтая)"],[186,"Хуанлун (Сычуань)"],[188,"Цзючжайгоу (Сычуань)"],[212,"Гора Эмэйшань (Сычуань)"],[214,"Большой Будда Лэшаня (Сычуань)"]],"CQ":[[84,"Сычуаньская впадина"],[86,"Река Чанцзян (Янцзы)"]],"TW":[[99,"Остров Тайвань"],[153,"Тайбэй"]],"HI":[[103,"Остров Хайнаньдао"],[105,"Острова Южно - Китайского моря"]],"GD":[[133,"Гуанчжоу"],[136,"Шэньчжен"]],"HK":[[149,"Сянган"]],"MO":[[151,"Аомын"]],"GX":[[182,"Пейзажи Гуйлиня (Гуанси)"]],"FJ":[[207,"Горы Уишань (Фуцзянь, Цзянси)"]]};
  let marking = false;
  const atlasIdeas = {
    "MO": "Исторический центр пешком. Начать у руин собора Святого Павла, пройти до площади Сенаду и оставить вечер для вида с башни Макао.",
    "HK": "День в Гонконге. Пик Виктория, Гонконгский парк и храм Мань Мо. Вечером на метро до набережной Цим Ша Цуй.",
    "NX": "Иньчуань за один день. Пагода храма Чэнтянь, затем район мечети Наньгуань. Китайские названия и отель есть в заметке.",
    "TJ": "Из Пекина на день. Пройти квартал Пяти авеню, затем выйти к реке Хайхэ.",
    "HE": "Выделить два дня на Чэндэ. Летняя резиденция и прогулка по храмовым комплексам.",
    "NM": "Хух-Хото и день в степи. Заранее подобрать легковой автомобиль для выезда за город.",
    "LN": "Вернуться в Шэньян ради дворца и усадьбы Чжана. На Цяньшань оставить отдельный день.",
    "JL": "Поездка к озеру Тяньчи на Чанбайшане. Оставить запасной день на случай тумана.",
    "HL": "Харбин за выходные. Центральная улица, набережная Сунгари и старый железнодорожный мост.",
    "SD": "Цзинань и Тайшань. Один день на городские источники, второй на гору.",
    "HB": "Ухань. Башня Жёлтого журавля утром, прогулка вдоль Восточного озера после обеда.",
    "GZ": "База в Гуйяне. Отдельный выезд к водопаду Хуангошу и день на старый город Цинъянь.",
    "TW": "Из Тайбэя в Цзюфэнь. Погулять по старым улицам и встретить закат с видом на побережье.",
    "YN": "Дали пешком. Утром три пагоды храма Чуншэн, днём старый город и вечером вид на озеро Эрхай."
};
  const atlasTrip = '<a class="at-trip" href="?section=trips&trip=YN"><b>Моя поездка · 29 апреля – 11 мая 2027</b><span>Куньмин → Дали → Лицзян → Шангри-Ла</span></a>';
  function atlasPlaces(id) {
    const g=window.ChinaGuide;
    if(!g) return '';
    const items=g.list(id).filter(e=>g.isPlace(e)&&g.cover(e)).slice(0,2);
    return items.length ? '<h2>Что посмотреть</h2><div class="at-grid">'+items.map(e=>'<a href="'+esc(g.href(id,e.id))+'"><img loading="lazy" src="'+esc(g.cover(e))+'" alt=""><b>'+esc(e.title)+'</b><small>'+esc(e.city)+'</small></a>').join('')+'</div>' : '';
  }
  function atlasWish(){
    const g=window.ChinaGuide;
    if(!g)return '';
    const list=g.list().filter(e=>g.status(e.id)==='want');
    return '<details class="at-wish"><summary>♡ Хочу посетить · '+list.length+'</summary>'+(list.map(e=>'<a href="'+esc(g.href(e.regions[0],e.id))+'">'+esc(e.title)+' · '+esc(e.city)+'</a>').join('')||'<p>Отметьте интересное место в путеводителе, и оно появится здесь.</p>')+'</details>';
  }
  function atlasSelect(id){
    if(!provinceById(id))return;
    if(marking){toggleVisited(id);return}
    state.selectedProvince=id;
    history.replaceState(null,'','?section=guide&province='+id);
    render();
  }
  function atlasDays(){
    const days=[
      ['29 апр','Москва','Вылет в Пекин'],['30 апр','Куньмин','Перелёт из Пекина и размещение'],
      ['1 мая','Куньмин','Каменный лес Шилинь','石林'],['2 мая','Дали','Поезд из Куньмина'],
      ['3 мая','Дали','Прогулка по Дали'],['4 мая','Дали','Озеро Эрхай','洱海'],
      ['5 мая','Лицзян','Поезд из Дали'],['6 мая','Лицзян','Старый город Лицзян','丽江古城'],
      ['7 мая','Лицзян','Нефритовая снежная гора','玉龙雪山'],['8 мая','Шангри-Ла','Ущелье Прыгающего тигра','虎跳峡'],
      ['9 мая','Шангри-Ла','Старый город Дукэцзун','独克宗古城'],['10 мая','Чэнду','Перелёт из Шангри-Ла'],['11 мая','Москва','Вылет из Чэнду']
    ];
    const i=Math.max(0,days.findIndex((d,j)=>j===Number(params.get('day')??4)));
    const [date,city,plan,cn]=days[i];
    const stops=i===4?[['09:00','Три пагоды храма Чуншэн','崇圣寺三塔'],['12:30','Старый город Дали','大理古城'],['17:30','Вид на Эрхай с горы Чжэмошань','者摩山']]:[['',plan,cn]];
    const tabs=days.map(([label],j)=>'<a '+(i===j?'aria-current="date" ':'')+'href="?section=trips&trip=YN&day='+j+'">'+label+'</a>').join('');
    const lines=stops.map(([time,name,address],j)=>'<div class="at-stop"><b>'+time+' '+name+'</b>'+(i===4&&!j?'<img src="media/saved/extra/pagody-1.jpg" alt="Три пагоды">':'')+(address?'<p lang="zh">'+address+'</p><details><summary>Показать водителю</summary><strong lang="zh">请送我到<br>'+address+'。谢谢！</strong></details>':'')+'</div>').join('');
    return '<section class="at-day"><a href="?section=trips">‹ Все поездки</a><p>Юньнань · 2027 · Проект маршрута</p><h1>'+city+' · '+date+'</h1><nav class="at-dates">'+tabs+'</nav>'+lines+'<a class="at-open" href="?section=guide&province=YN#province">Путеводитель по Юньнани ›</a></section>';
  }


  function renderGuide(){
    const selected = provinceById(state.selectedProvince) || provinceById('YN');
    const map = `
      <div class="at-tabs"><button id="atStudy" aria-pressed="${!marking}">Изучаю</button><button id="atMark" aria-pressed="${marking}">Где я был</button></div>
      <section class="library-map" aria-label="Карта посещённых регионов">
        <div class="map-inline" id="libMap"></div>
        <p id="visitedTotal" aria-live="polite">Посещено регионов: ${state.visited.length}</p>
      </section>
      <div class="region-picker">
        <label for="regionPicker">Регион</label>
        <select id="regionPicker">
          ${data.provinces.map(p => `<option value="${p.id}"${state.selectedProvince === p.id ? ' selected' : ''}>${p.cn} · ${p.ru}</option>`).join('')}
        </select>
      </div>
      <label class="visit-control"><input type="checkbox" id="visitedRegion" ${isVisited(selected.id) ? 'checked' : ''}> Я был в этом регионе</label>`;

    const notes = window.TRAVEL_NOTES?.[selected.id] || [];
    const picture = regionPictures[selected.id];
    const detailFavBase = { id:`province:${selected.id}`, type:'регион', title:`${selected.ru} · ${selected.cn}`, raw:`${selected.intro} Города: ${selected.cities.join(', ')}. Места: ${selected.places.join(', ')}. Маршрут: ${selected.routes.join('; ')}.`, source:`Путеводитель · ${selected.ru}` };
    const side = `
      <div class="side-panel province-panel" id="province">
        ${picture ? '<a class="at-cover" href="books/geography.html#p'+picture[2]+'"><img alt="'+esc(picture[1])+'" src="'+picture[0]+'"><span lang="zh">'+selected.cn+'</span><b>'+selected.ru+'</b></a>' : ''}
        <div class="province-head">
          <div>
            ${picture?'':'<div class="province-cn-large">'+selected.cn+'</div><div class="province-ru-large">'+selected.ru+'</div>'}
            <p>${selected.intro}</p>
            <div class="hero-underline small"></div>
          </div>
        </div>
        ${selected.id==='YN'?atlasTrip:''}
        ${atlasPlaces(selected.id)}
        <div class="at-idea"><b>Идея для поездки</b><p>${esc(atlasIdeas[selected.id] || [selected.cities[0],...selected.places.slice(0,2)].filter(Boolean).join(' → '))}</p></div>
        <nav class="guide-notes" aria-label="Заметки о путешествиях">
          ${notes.length ? `<details><summary>Заметки о регионе · ${notes.length}</summary>${notes.map(note=>`<a href="travel/${selected.id}.html#n${note.id}">${esc(note.title)}</a>`).join('')}</details>` : ''}
          <a href="travel/index.html">Все заметки о путешествиях</a>
          ${geographyTopics[selected.id]?.length ? `<details><summary>География Китая · ${geographyTopics[selected.id].length} тем</summary>${geographyTopics[selected.id].map(([page,title])=>`<a href="books/geography.html#p${page}">${esc(title)}</a>`).join('')}</details>` : ''}
        </nav>
        ${window.ChinaGuide ? window.ChinaGuide.summary(selected.id) : ''}
        <div class="info-list">
          <div class="info-card">
            <div class="info-body">
              <div class="info-row"><h3>Города</h3>${makeFavoriteButton({...detailFavBase,id:`province-cities:${selected.id}`,title:`${selected.ru} · Города`,raw:`${selected.cities.join(' · ')}`,source:`Путеводитель · ${selected.ru}`})}</div>
              <p>${placeLinks(selected.cities)}</p>
            </div>
          </div>
          <div class="info-card">
            <div class="info-body">
              <div class="info-row"><h3>Достопримечательности</h3>${makeFavoriteButton({...detailFavBase,id:`province-places:${selected.id}`,title:`${selected.ru} · Достопримечательности`,raw:`${selected.places.join(' · ')}`,source:`Путеводитель · ${selected.ru}`})}</div>
              <p>${placeLinks(selected.places)}</p>
            </div>
          </div>
          <div class="info-card">
            <div class="info-body">
              <div class="info-row"><h3>Маршруты</h3>${makeFavoriteButton({...detailFavBase,id:`province-routes:${selected.id}`,title:`${selected.ru} · Маршруты`,raw:`${selected.routes.join(' · ')}`,source:`Путеводитель · ${selected.ru}`})}</div>
              <p>${selected.routes.join(' · ')}</p>
            </div>
          </div>
          ${selected.notes ? `<div class="info-card">
            <div class="info-body">
              <div class="info-row"><h3>Из блокнота</h3>${makeFavoriteButton({...detailFavBase,id:`province-notes:${selected.id}`,title:`${selected.ru} · Из блокнота`,raw:`${selected.notes.places.join(' · ')}. ${selected.notes.facts.join(' · ')}`,source:`Блокнот · ${selected.ru}`})}</div>
              <p>${selected.notes.places.join(' · ')}</p>
              ${selected.notes.facts.length ? `<ul class="note-facts">${selected.notes.facts.map(f => `<li>${f}</li>`).join('')}</ul>` : ''}
            </div>
          </div>` : ''}
        </div>

      </div>`;

    return pageChrome('Мой Китай','Личный атлас путешествий, культуры и открытий',map+`<div class="at-card">${picture?'<img src="'+picture[0]+'" alt="">':''}<div><span lang="zh">${selected.cn}</span><h2>${selected.ru}</h2><p>${esc(selected.cities.slice(0,4).join(' · '))}</p></div></div><a class="at-open" href="#province">Открыть путеводитель ›</a>${selected.id==='YN'?atlasTrip:''}${atlasWish()}`,side);
  }

  function renderLibrary(){
    const bookCard = book => {
      const page = {'book-tea-culture':'books/chinese-tea-culture.html','book-tea-history':'books/tea-history.html','book-culture':'books/culture.html','book-history':'books/history.html','book-geo':'books/geography.html','book-culture-outline':'books/culture-outline.html','book-culture-course':'books/culture-course.html','book-china-and-chinese':'books/china-and-chinese.html','book-tan-picture':'books/tan-picture.html','book-chinese-food':'books/chinese-food.html','book-chinese-gardens':'books/chinese-gardens.html','book-chinese-culture':'books/chinese-culture.html','book-chinese-mythology':'books/chinese-mythology.html'}[book.id];
      const href = page || `?section=library&amp;book=${book.id}`;
      const read = window.BookRead ? window.BookRead.is(book.id) : false;
      return `
      <article class="shelf-book ${read ? 'is-read' : ''}">
        <a class="shelf-link" href="${href}" data-book-open="${book.id}">
          <span class="shelf-cover-wrap"><img class="shelf-cover" src="${book.cover}" alt=""></span>
          <span class="shelf-title">${esc(book.title)}</span>
          <span class="shelf-cn" lang="zh">${esc(book.cn)}</span>
        </a>
        <button class="read-btn ${read ? 'active' : ''}" type="button" data-read-book="${esc(book.id)}" aria-pressed="${read}">${read ? '✓ Прочитано' : '○ Прочитано'}</button>
        ${makeFavoriteButton({id:`book:${book.id}`, type:'книга', title:book.title, raw:book.note, source:'Библиотека'})}
      </article>`;
    };
    const readBooks = (() => { try { return JSON.parse(localStorage.getItem('my-china-read-books') || '[]'); } catch(e){ return []; } })();
    const isFresh = b => b.isNew && !readBooks.includes(b.id);
    const freshBooks = data.books.filter(b => !b.ref && isFresh(b));
    const plainBooks = data.books.filter(b => !b.ref && !b.shelf && !isFresh(b));
    const shelves = [];
    if (freshBooks.length) shelves.push({ name: 'Новинки', books: freshBooks });
    data.books.forEach(b => {
      if (!b.shelf || b.ref || isFresh(b)) return;
      let sh = shelves.find(x => x.name === b.shelf);
      if (!sh) shelves.push(sh = { name: b.shelf, books: [] });
      sh.books.push(b);
    });
    const books = plainBooks.map(bookCard).join('');
    const shelvesHtml = shelves.map(sh =>
      `<h2 class="shelf-heading">${esc(sh.name)}</h2><div class="shelf-grid">${sh.books.map(bookCard).join('')}</div>`).join('');
    const plainHtml = plainBooks.length ? `<h2>Книги и материалы</h2><div class="shelf-grid">${books}</div>` : '';
    return `<section class="library-books">${plainHtml}${shelvesHtml}</section>`;
  }

  function renderBook(bookId){
    const directBooks = {
      'book-tea-culture': 'books/chinese-tea-culture.html',
      'book-tea-history': 'books/tea-history.html',
      'book-culture': 'books/culture.html',
      'book-history': 'books/history.html',
      'book-geo': 'books/geography.html',
      'book-culture-outline': 'books/culture-outline.html',
      'book-culture-course': 'books/culture-course.html',
      'book-china-and-chinese': 'books/china-and-chinese.html',
      'book-tan-picture': 'books/tan-picture.html',
      'book-chinese-food': 'books/chinese-food.html',
      'book-chinese-gardens': 'books/chinese-gardens.html',
      'book-chinese-culture': 'books/chinese-culture.html',
      'book-chinese-mythology': 'books/chinese-mythology.html'
    };
    if (directBooks[bookId]) {
      window.location.replace(directBooks[bookId]);
      return '';
    }
    const book = data.books.find(b => b.id === bookId) || data.books[0];
    const sections = book.sections.map((s, idx) => `<div class="book-section" id="part-${idx}"><div class="book-number">${idx+1}</div><div class="book-section-copy"><div class="book-section-head"><h3>${s.title}</h3>${makeFavoriteButton({ id:`book-section:${book.id}:${idx}`, type:'фрагмент книги', title:`${book.title} · ${s.title}`, raw:s.text, source:`Библиотека · ${book.title}` })}</div><p>${s.text}</p></div></div>`).join('');
    const toc = book.sections.length > 2 ? `<nav class="book-toc" aria-label="Оглавление"><h3>Оглавление</h3><ol>${book.sections.map((s, idx) => `<li><a href="#part-${idx}"><span class="toc-num">${idx+1}</span><span>${s.title}</span></a></li>`).join('')}</ol></nav>` : '';
    const side = `
      <div class="side-panel book-side">
        <img src="${book.cover}" class="book-cover-large" alt="${esc(book.title)}" />
        <div class="book-side-copy">
          <div class="book-copy-row"><h2>${book.title}</h2>${makeFavoriteButton({ id:`book:${book.id}:summary`, type:'книга', title:book.title, raw:book.takeaway, source:`Библиотека · ${book.title}` })}</div>
          <div class="book-cn">${book.cn}</div>
          <small>${book.meta}</small>
          <p class="book-warning">${book.outdated}</p>
        </div>
      </div>`;
    const content = `
      <a class="back-btn" href="?section=library">← В Библиотеку</a>
      <button class="read-btn book-read-btn ${window.BookRead && window.BookRead.is(book.id) ? 'active' : ''}" type="button" data-read-book="${esc(book.id)}" aria-pressed="${window.BookRead ? window.BookRead.is(book.id) : false}">${window.BookRead && window.BookRead.is(book.id) ? '✓ Прочитано' : '○ Прочитано'}</button>
      <div class="book-layout">
        ${book.id === 'book-tea-culture' ? '<a class="back-btn" href="books/chinese-tea-culture.html">Читать подробный справочник · 6 глав, 10 знаменитых чаёв →</a>' : ''}
        ${book.id === 'book-tea-history' ? '<a class="back-btn" href="books/tea-history.html">Читать конспект «Истории чая» · по главам →</a>' : ''}
        ${book.id === 'book-culture' ? '<a class="back-btn" href="books/culture.html">Читать курс по культуре · 103 темы →</a>' : ''}
        ${book.id === 'book-history' ? '<a class="back-btn" href="books/history.html">Читать иллюстрированный курс по истории →</a>' : ''}
        ${book.id === 'book-geo' ? '<a class="back-btn" href="books/geography.html">Читать иллюстрированное содержание · 97 тем →</a>' : ''}
        <div class="book-takeaway-block"><h3>О книге</h3><p>${book.note}</p><div class="book-main-idea"><strong>Главное:</strong> ${book.takeaway}</div></div>
        ${toc}
        <div class="book-sections">${sections}</div>
      </div>`;
    return pageChrome(book.title, 'Подробный разбор содержания', content, side);
  }

  /* Древовидная схема — условная учебная группировка по ведущим операциям.
     Реальные производственные цепочки различаются: это не официальный стандарт
     деления всех чаёв на две строго обособленные технологии. */
  const teaClassifications = [
    {id:'green',ru:'Зелёный чай',cn:'绿茶',group:'fix',symbol:'🍃',desc:'Фиксация нагревом прекращает активное окисление. Свежесть, зелень, ореховые и цветочные оттенки.',examples:[['西湖龙井','Сиху Лунцзин'],['碧螺春','Билочунь']],detail:'Варианты: 炒青 (обжарка), 烘青 (сушка нагревом), 蒸青 (паровая фиксация), 晒青 (солнечная сушка после фиксации).'},
    {id:'yellow',ru:'Жёлтый чай',cn:'黄茶',group:'fix',symbol:'🌾',desc:'После фиксации следует 闷黄 — особое томление. Мягкий, округлый вкус с нежными растительными нотами.',examples:[['君山银针','Цзюньшань Иньчжэнь'],['蒙顶黄芽','Мэндин Хуанъя']],detail:'Подгруппы по сырью: 黄芽茶 (почковый), 黄小茶 (молодой лист), 黄大茶 (более крупный лист).'},
    {id:'black',ru:'Чёрный чай',cn:'黑茶',group:'fix',symbol:'🫖',desc:'Микробиологическая постферментация, нередко с выдержкой. Древесные, ореховые и глубокие тона.',examples:[['安化黑茶','Аньхуа Хэйча'],['六堡茶','Любао']],detail:'Пуэр (普洱茶) бывает двух основных видов: 生普洱 (шэн-пуэр) — без ускоренной влажной ферментации; 熟普洱 (шу-пуэр) — с ускоренной микробной ферментацией 渥堆. Это разные технологии производства и разные вкусовые профили.'},
    {id:'white',ru:'Белый чай',cn:'白茶',group:'wither',symbol:'🌱',desc:'Преимущественно завяливание и сушка. Нежный аромат, цветочные и медовые оттенки.',examples:[['白毫银针','Байхао Иньчжэнь'],['白牡丹','Бай Мудань']],detail:'Основные категории по сырью: 白毫银针, 白牡丹, 贡眉, 寿眉.'},
    {id:'oolong',ru:'Улун',cn:'乌龙茶',group:'wither',symbol:'🌿',desc:'Частичное окисление, фиксация и часто обжарка. От цветочно-свежего до плотного и пряного.',examples:[['铁观音','Те Гуань Инь'],['大红袍','Да Хун Пао']],detail:'Основные школы: 闽南乌龙, 闽北乌龙, 广东乌龙 и 台湾乌龙. Красный улун 红乌龙 остаётся улуном.'},
    {id:'red',ru:'Красный чай',cn:'红茶',group:'wither',symbol:'🍂',desc:'Выраженное ферментативное окисление листа. Мёд, солод, фрукты, ягоды, насыщенный настой.',examples:[['祁门红茶','Цимэнь Хунча'],['滇红','Дяньхун']],detail:'Подвиды: 小种红茶, 工夫红茶, 红碎茶. 晒红 — красный чай с сушкой на солнце, не седьмой класс.'}
  ];

  const TEA_GROUP_OF = {green:'fix',yellow:'fix',black:'fix',white:'wither',oolong:'wither',red:'wither'};

  const TEA_GROUPS = {
    fix:{cn:'杀青组', ru:'группа фиксации',
      desc:'杀青 (shāqīng), буквально «убить зелень» — тепловая фиксация. Прогрев листа в первые часы после сбора. Нагрев разрушает ферменты, и лист перестаёт окисляться: остаются зелёный цвет и свежий вкус. У чёрного чая 黑茶 после фиксации идёт микробиологическая постферментация, поэтому он в этой группе, но вкус у него другой.'},
    wither:{cn:'萎凋组', ru:'группа завяливания',
      desc:'萎凋 (wěidiāo), буквально «увядание» — завяливание. Лист подвяливают на воздухе: он теряет часть влаги и начинает отдавать аромат. Дальше пути расходятся: белый чай только досушивают, улун частично окисляют и обжаривают, красный окисляют полностью.'},
    other:{cn:'其他', ru:'производные и особые случаи',
      desc:'Это не ещё один класс, а всё, что стоит рядом с шестью. Пуэр 普洱 — разновидность чёрного чая 黑茶 с двумя технологиями, 生 и 熟. 再加工茶 — цветочные и ароматизированные чаи на основе готового листа. 代用茶 — настои растений, которые не из чайного куста. GABA — способ обработки, применимый к разным классам.'}
  };

  function tea6Card(t){
    return '<article class="tea6-card tea6-'+t.id+'">'+
      '<a class="tea6-btn" href="tea/'+t.id+'.html">'+
        '<img src="assets/tea/leaf-'+t.id+'.webp" alt="Сухой лист: '+esc(t.ru)+'" loading="lazy">'+
        '<span class="tea6-txt"><span class="tea6-cn-big">'+esc(t.cn)+'</span>'+
        '<span class="tea6-ru">'+esc(t.ru)+'</span>'+
        '<span class="tea6-desc">'+esc(t.desc)+'</span></span>'+
        '<span class="tea6-ex">'+t.examples.map(function(x){return esc(x[0]);}).join(' · ')+' →</span>'+
      '</a></article>';
  }

  function renderTea(){
    const groupBlock=(id,title)=>{
      const items=teaClassifications.filter(function(t){return t.group===id;}).map(tea6Card).join('');
      const g=TEA_GROUPS[id];
      return '<div class="tea6-group">'+
        '<div class="tea6-group-title"><span class="tea6-group-name"><span class="tea6-cn">'+g.cn+'</span> — '+g.ru+'</span>'+
        '<button class="tea6-chip" type="button" aria-expanded="false" aria-controls="tea-group-info-'+id+'" data-group-info="'+id+'">описание <span aria-hidden="true">▾</span></button></div>'+
        '<div class="tea6-group-info" id="tea-group-info-'+id+'" hidden><p>'+g.desc+'</p></div>'+
        '<div class="tea6-grid">'+items+'</div></div>';
    };
    const intro='<section class="tea-classification tea6" id="tea-classification">'+
      '<div class="tea6-kick">六大茶类 · КЛАССИФИКАЦИЯ</div>'+
      '<h2>Классификация китайского чая</h2>'+
      '<p class="tea6-lead">Шесть основных классов <span class="tea6-cn">六大茶类</span> различаются прежде всего технологией обработки листа.</p>'+
      '<a class="tea6-mini" href="tea/classification.html" style="margin:12px 0;display:flex"><img src="assets/tea/leaf-oolong.webp" alt="Чайный лист" loading="lazy"><span class="tea6-mini-txt"><span class="tea6-mini-cn">茶叶分类 · 六大茶类</span><span class="tea6-mini-ru">Подробная классификация и технологии</span><span class="tea6-mini-desc">Химия, стадии обработки, 25 подгрупп, 46 китайских терминов с переводом →</span></span></a>'+
      groupBlock('fix','группа фиксации')+
      groupBlock('wither','группа завяливания')+
      '<div class="tea6-group">'+
      '<div class="tea6-group-title"><span class="tea6-group-name"><span class="tea6-cn">其他</span> — производные и особые случаи</span>'+
      '<button class="tea6-chip" type="button" aria-expanded="false" aria-controls="tea-group-info-other" data-group-info="other">описание <span aria-hidden="true">▾</span></button></div>'+
      '<div class="tea6-group-info" id="tea-group-info-other" hidden><p>'+TEA_GROUPS.other.desc+'</p></div>'+
      '<div class="tea6-mini-grid">'+
       '<a class="tea6-mini" href="tea/black.html#section-1"><img src="assets/tea/extra-puer.webp" alt="Блин пуэра" loading="lazy"><span class="tea6-mini-txt"><span class="tea6-mini-cn">普洱茶</span><span class="tea6-mini-ru">Пуэры</span><span class="tea6-mini-desc">生茶 — шэн-пуэр · 熟茶 — шу-пуэр</span></span></a>'+
       '<a class="tea6-mini" href="tea/scented.html"><img src="assets/tea/extra-jasmine.webp" alt="Чай с жасмином" loading="lazy"><span class="tea6-mini-txt"><span class="tea6-mini-cn">再加工茶</span><span class="tea6-mini-ru">Ароматизированные чаи</span><span class="tea6-mini-desc">Цветочные и ароматизированные на основе готового чая</span></span></a>'+
       '<a class="tea6-mini" href="tea.html#cand"><img src="assets/tea/extra-chrys.webp" alt="Сушёная хризантема" loading="lazy"><span class="tea6-mini-txt"><span class="tea6-mini-cn">代用茶</span><span class="tea6-mini-ru">Чаи-заменители</span><span class="tea6-mini-desc">Настои растений, которые не относятся к чайному кусту</span></span></a>'+
       '<a class="tea6-mini" id="gaba" href="tea/gaba.html"><img src="assets/tea/extra-gaba.webp" alt="Сферическая скрутка листа" loading="lazy"><span class="tea6-mini-txt"><span class="tea6-mini-cn">伽玛茶</span><span class="tea6-mini-ru">GABA-чай</span><span class="tea6-mini-desc">Особая технология обработки в бескислородной среде</span></span></a>'+
      '</div></div>'+
            '</section>';

    return pageChrome('Дао чая','Справочник китайского чая', '<div class="tea-personal-header"><a class="back-btn" href="tea.html#best">Мои дегустации →</a></div>'+intro);
  }

  
  function renderTrips(){
    if(params.get('trip')==='YN')return atlasDays();
    const groups = [['plan','Планы'],['past','Прошедшие поездки']].map(([status,title]) => {
      const rows = data.trips.filter(t => t.status === status).map(t => `<article id="${t.id}" class="content-card trip-card"><div>
        <h3>${esc(t.title)}</h3>${t.id==='trip-1'?'<a class="at-open" href="?section=trips&trip=YN">По дням ›</a>':''}<small>${esc(t.dates)}</small><p>${esc(t.route)}</p><details><summary>О поездке</summary><p>${esc(t.summary)}</p></details>
        <a class="source-link" href="?section=guide&amp;province=${t.province}">${esc(provinceById(t.province).ru)} · Путеводитель</a></div>
        ${makeFavoriteButton({id:`trip:${t.id}`,type:'поездка',title:t.title,raw:`${t.route}. ${t.summary}`,source:'Поездки'})}</article>`).join('');
      return `<section><h2>${title}</h2><div class="cards-grid">${rows}</div></section>`;
    }).join('');
    return pageChrome('Поездки','Мои маршруты по Китаю',groups);
  }

  function sourceUrl(item){
    const [type,id,part] = item.id.split(':');
    if(type === 'book-frag') return 'books/' + id + '.html';
    if(type.startsWith('province') && provinceById(id)) return '?section=guide&province='+id;
    if(type === 'tea') return 'tea.html#'+encodeURIComponent(id);
    if(type === 'trip') return '?section=trips#'+encodeURIComponent(id);
    if(type.startsWith('book') && data.books.some(b=>b.id===id)) { const pages={'book-tea-culture':'books/chinese-tea-culture.html','book-tea-history':'books/tea-history.html','book-culture':'books/culture.html','book-history':'books/history.html','book-geo':'books/geography.html'}; return pages[id] || '?section=library&book='+id+(type==='book-section'?'#part-'+Number(part):''); }
    return '';
  }

  function renderReferences(){
    const favs = window.Favorites.all();
    const content = favs.length ? favs.map(item => `
      <article class="content-card reference-card" data-ref-id="${esc(item.id)}">
        <div class="content-row"><div><h3>${esc(item.title)}</h3><div class="book-cn">${esc(item.type || 'факт')}</div></div><button class="remove-fav" data-remove-fav="${esc(item.id)}">Удалить</button></div>
        <p>${esc(item.raw)}</p>
        ${item.pretty ? `<div class="ai-result">${esc(item.pretty)}</div>` : ''}
        <div class="ref-actions"><button class="ai-btn" data-ai="${esc(item.id)}">${item.pretty ? 'ИИ · переделать' : 'ИИ · оформить'}</button>${sourceUrl(item) ? `<a class="source-link" href="${esc(sourceUrl(item))}">${esc(item.source)}</a>` : esc(item.source)}</div>
      </article>`).join('') : '';
    const mythBlock = '<a class="myth-entry" href="myth.html"><span class="myth-entry-cn">神话</span><span class="myth-entry-copy"><b>Мифология Китая</b><small>Справочник персонажей: кто это, за что отвечает, откуда известен — 57 записей в 8 категориях</small></span><span class="myth-entry-go">→</span></a>';
    const savedEntry = (href, cn, title, note) => `<a class="myth-entry" href="${href}"><span class="myth-entry-cn">${cn}</span><span class="myth-entry-copy"><b>${title}</b><small>${note}</small></span><span class="myth-entry-go">→</span></a>`;
    const savedBlock = '<h2>Сохранённое из Telegram</h2>'
      + savedEntry('saved.html?sec=lang','语','Китайский язык и учёба','Методика, фонетика, аудирование, учебники, каналы и сериалы — 12 постов')
      + savedEntry('saved.html?sec=culture','文','Культура и история','Династии, эпохи, памятники, лекции — 6 постов')
      + savedEntry('saved.html?sec=food','食','Кулинария','Рецепты из канала «Кулинарные заметки» — 188 постов')
      + savedEntry('saved.html?sec=meds','家','Быт','Здоровье, привычки, китайская аптека — 1 пост')
      + savedEntry('saved.html?sec=other','杂','Не по теме','Нейросети, промпты, техника, кино и прочее — 59 постов');
    const cityBlock = '<h2>Путешествия</h2>' + savedEntry('cities.html','城','Города Китая','39 городов: обзор, история, современность, местные особенности. По книге «Города Китая», 2008 год');
    const basics = '<h2>Справочный портал</h2>' + mythBlock + cityBlock + savedBlock + '';
    return pageChrome('Справочники','Люди, учения и сохранённые материалы', basics+'<h2 id="my-favorites">Моё избранное</h2>'+savedEntry('favorite-routes.html','行','Маршруты по Китаю','Пять маршрутов по дням с картами, фотографиями и ночёвками')+content);
  }

  function render(){
    try {
      renderNav();
      let html = '';
      if(state.section === 'guide') html = renderGuide();
      if(state.section === 'library') html = state.currentBook ? renderBook(state.currentBook) : renderLibrary();
      if(state.section === 'tea') html = renderTea();
      if(state.section === 'trips') html = renderTrips();
      if(state.section === 'references') html = renderReferences();
      document.getElementById('main').innerHTML = html;
      bindPageEvents();
    } catch (err) {
      // Пустой белый экран хуже понятной ошибки (бывает в самолёте, когда часть кэша не догрузилась)
      const main = document.getElementById('main');
      if (main) {
        main.innerHTML = '<div class="empty-state" style="padding:40px 20px;text-align:center">' +
          '<p>Не удалось открыть раздел.</p>' +
          '<button type="button" onclick="location.reload()" style="margin-top:12px;padding:10px 18px;border-radius:999px;border:0;background:#124738;color:#f2f8f3;font:600 15px system-ui,sans-serif;cursor:pointer">Обновить</button>' +
          '</div>';
      }
    }
  }


  /* ===== карты из набора (SVG) ===== */
  const mapCache = {};
  function loadMap(kind){
    if (mapCache[kind]) return Promise.resolve(mapCache[kind]);
    return fetch('assets/maps/china-' + kind + '.svg')
      .then(r => r.ok ? r.text() : '')
      .then(t => { mapCache[kind] = t; return t; })
      .catch(() => '');
  }
  function applyVisited(root){
    root.querySelectorAll('[data-region]').forEach(function(p){
      p.dataset.visited = String(isVisited(p.dataset.region));
      p.classList.toggle('at-selected', !marking && p.dataset.region===state.selectedProvince);
      p.setAttribute('aria-pressed',marking?p.dataset.visited:String(p.dataset.region===state.selectedProvince));
    });
  }
  function toggleVisited(id){
    if (isVisited(id)) state.visited = state.visited.filter(x => x !== id); else state.visited.push(id);
    saveVisited();
    const box=document.getElementById('visitedRegion');
    if(box)box.checked=isVisited(state.selectedProvince);
    document.querySelectorAll('[data-toggle-visited]').forEach(function(b){
      b.classList.toggle('active', isVisited(b.dataset.toggleVisited));
    });
    const root = document.querySelector('#libMap svg');
    if (root) applyVisited(root);
    const total = document.getElementById('visitedTotal');
    if (total) total.textContent = 'Посещено регионов: ' + state.visited.length;
  }
  function mountMaps(){
    const l = document.getElementById('libMap');
    if (l && !l.dataset.mounted){
      l.dataset.mounted = '1';
      loadMap('library').then(function(svg){
        if (!svg) return;
        l.innerHTML = svg;
        const r = l.querySelector('svg');
        if (r){ r.removeAttribute('width'); r.removeAttribute('height'); r.style.width = '100%'; r.style.height = 'auto'; }
        applyVisited(l);
        l.querySelectorAll('[data-region]').forEach(function(p){
          p.setAttribute('role','button');
          p.setAttribute('tabindex','0');
          p.style.cursor = 'pointer';
          p.addEventListener('click', () => atlasSelect(p.dataset.region));
          p.addEventListener('keydown', e => {
            if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); atlasSelect(p.dataset.region); }
          });
        });
      });
    }
  }
  function bindPageEvents(){
    document.querySelectorAll('[data-book-open]').forEach(a => a.addEventListener('click', () => {
      try {
        const id = a.dataset.bookOpen;
        const list = JSON.parse(localStorage.getItem('my-china-read-books') || '[]');
        if (!list.includes(id)) { list.push(id); localStorage.setItem('my-china-read-books', JSON.stringify(list)); }
      } catch(e){}
    }));
    document.querySelectorAll('[data-read-book]').forEach(btn => btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!window.BookRead) return;
      const on = window.BookRead.toggle(btn.dataset.readBook);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? '✓ Прочитано' : '○ Прочитано';
      const art = btn.closest('.shelf-book');
      if (art) art.classList.toggle('is-read', on);
    }));
    if (window.FavPicker) {
      if (state.section === 'library' && state.currentBook) {
        const BOOK_SLUG = {'book-geo':'geography','book-tea-culture':'chinese-tea-culture','book-culture-outline':'culture-outline','book-culture-course':'culture-course','book-china-and-chinese':'china-and-chinese','book-tan-picture':'tan-picture'};
        const bk = data.books.find(b => b.id === state.currentBook);
        window.FavPicker.mount(document.getElementById('main'), { slug: BOOK_SLUG[state.currentBook] || state.currentBook.replace(/^book-/, ''), title: bk ? bk.title : 'Книга' });
      } else {
        window.FavPicker.mount(document.getElementById('main'), null);
      }
    }
    document.querySelectorAll('[data-group-info]').forEach(btn => btn.addEventListener('click', () => {
      const box = document.getElementById('tea-group-info-'+btn.dataset.groupInfo);
      if(!box) return;
      box.hidden = !box.hidden;
      btn.setAttribute('aria-expanded', String(!box.hidden));
      btn.classList.toggle('open', !box.hidden);
    }));
    document.querySelectorAll('[data-tea-toggle]').forEach(btn => btn.addEventListener('click', () => {
      const detail = document.getElementById('tea-detail-'+btn.dataset.teaToggle);
      if (!detail) return;
      detail.hidden = !detail.hidden;
      btn.setAttribute('aria-expanded', String(!detail.hidden));
    }));
    mountMaps();
    const picker = document.getElementById('regionPicker');
    if(picker){
      picker.onchange=()=>{marking=false;atlasSelect(picker.value)};
      document.getElementById('atStudy').onclick=()=>{marking=false;render()};
      document.getElementById('atMark').onclick=()=>{marking=true;render()};
    }
    const dateLink=document.querySelector('.at-dates [aria-current]');
    if(dateLink)dateLink.parentElement.scrollLeft=dateLink.offsetLeft-dateLink.parentElement.clientWidth/2+dateLink.offsetWidth/2;
    const visited = document.getElementById('visitedRegion');
    if(visited) visited.onchange = () => toggleVisited(state.selectedProvince);
    document.querySelectorAll('.fav-btn').forEach(btn => btn.onclick = (e) => {
      e.stopPropagation();
      const payload = JSON.parse(btn.dataset.fav.replace(/&apos;/g, "'"));
      window.Favorites.toggle(payload);
      render();
    });
    document.querySelectorAll('[data-remove-fav]').forEach(btn => btn.onclick = () => {
      const id = btn.dataset.removeFav;
      const items = window.Favorites.all().filter(x => x.id !== id);
      localStorage.setItem('my-china-favorites-v2', JSON.stringify(items));
      render();
    });
    document.querySelectorAll('[data-ai]').forEach(btn => btn.onclick = async () => {
      if(state.aiBusy) return;
      const id = btn.dataset.ai;
      const items = window.Favorites.all();
      const item = items.find(x => x.id === id);
      if(!item) return;
      state.aiBusy = true;
      btn.textContent = 'ИИ…';
      try {
        item.pretty = await window.Favorites.beautify(item);
        localStorage.setItem('my-china-favorites-v2', JSON.stringify(items));
      } catch(err){
        state.aiBusy = false;
        btn.textContent = 'Повторить · ИИ недоступен';
        return;
      }
      state.aiBusy = false;
      render();
    });
  }

  function panelWidth(){
    const sb = document.getElementById('sidebar');
    if (!sb) return 0;
    const w = Math.round(sb.getBoundingClientRect().width);
    document.documentElement.style.setProperty('--panel-w', w + 'px');
    return w;
  }
  function openDrawer(){ panelWidth(); state.drawerOpen = true; document.getElementById('mobileMenuBtn').setAttribute('aria-expanded','true'); document.body.classList.add('drawer-open'); }
  function closeDrawer(){ state.drawerOpen = false; document.getElementById('mobileMenuBtn').setAttribute('aria-expanded','false'); document.body.classList.remove('drawer-open'); }

  document.getElementById('mobileMenuBtn').onclick = () => state.drawerOpen ? closeDrawer() : openDrawer();
  document.addEventListener('keydown', e => { if(e.key === 'Escape' && state.drawerOpen) closeDrawer(); });
  document.getElementById('overlay').onclick = closeDrawer;

  /* Свайп панели — как в Тингли: тянем от левого края, закрываем движением влево */
  (function(){
    let drag = null;
    const sidebar = () => document.getElementById('sidebar');
    const narrow = () => window.innerWidth < 960;
    document.addEventListener('touchstart', function(e){
      if (!narrow()) return;
      const sb = sidebar(); if (!sb) return;
      const t = e.touches[0];
      const open = document.body.classList.contains('drawer-open');
      const onSidebar = e.target && e.target.closest && e.target.closest('#sidebar');
      if (open && onSidebar) drag = { x:t.clientX, y:t.clientY, mode:'close', armed:false };
      else if (!open && t.clientX < 24) drag = { x:t.clientX, y:t.clientY, mode:'open', armed:false };
    }, { passive:true });

    document.addEventListener('touchmove', function(e){
      if (!drag) return;
      const sb = sidebar(); if (!sb) return;
      const t = e.touches[0];
      const dx = t.clientX - drag.x, dy = Math.abs(t.clientY - drag.y);
      const w = sb.offsetWidth;
      if (!drag.armed) {
        if (Math.abs(dx) < 12 || Math.abs(dx) < dy * 1.4) return;
        drag.armed = true; sb.classList.add('dragging');
        document.body.classList.add('drawer-drag');
      }
      if (Math.abs(dx) < dy) return;
      if (drag.mode === 'close') sb.style.transform = 'translateX(' + Math.min(0, dx) + 'px)';
      else sb.style.transform = 'translateX(' + Math.max(-w, dx - w) + 'px)';
    }, { passive:true });

    document.addEventListener('touchend', function(e){
      if (!drag) return;
      const sb = sidebar();
      const dx = e.changedTouches[0].clientX - drag.x;
      const armed = drag.armed;
      if (sb){ sb.classList.remove('dragging'); sb.style.transform = ''; }
      document.body.classList.remove('drawer-drag');
      if (armed) {
        if (drag.mode === 'close' && dx < -55) closeDrawer();
        else if (drag.mode === 'open' && dx > 55) openDrawer();
      }
      drag = null;
    }, { passive:true });
  })();

  /* Обновление приложения: проверяем новую версию при возврате и предлагаем обновить */
  function swUpdateBar(){
    if (document.getElementById('swUpd')) return;
    const bar = document.createElement('div');
    bar.id = 'swUpd'; bar.className = 'update-bar';
    const label = document.createElement('span');
    label.textContent = 'Доступна новая версия';
    const go = document.createElement('button');
    go.textContent = 'Обновить';
    go.onclick = () => location.reload();
    const close = document.createElement('button');
    close.className = 'upd-close'; close.textContent = '×';
    close.setAttribute('aria-label', 'Скрыть');
    close.onclick = () => bar.remove();
    bar.appendChild(label); bar.appendChild(go); bar.appendChild(close);
    document.body.appendChild(bar);
  }
  window.swUpdateBar = swUpdateBar;

  if('serviceWorker' in navigator){
    let hadController = !!navigator.serviceWorker.controller, updating = false;
    navigator.serviceWorker.register('sw.js?v=' + window.APP_VER, { updateViaCache: 'none' }).then(reg => {
      const chk = () => {
        if (document.visibilityState !== 'visible' || updating) return;
        updating = true;
        if (!reg || !reg.update) { updating = false; return; }
        reg.update().catch(() => {}).then(() => { updating = false; });
      };
      document.addEventListener('visibilitychange', chk);
      window.addEventListener('focus', chk);
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController) { hadController = true; return; }
        swUpdateBar();
      });
    }).catch(() => {});
  }
  (function backToTop(){
    const btn = document.getElementById('totop');
    if(!btn) return;
    let ticking = false;
    const upd = () => { btn.classList.toggle('show', window.scrollY > 500); ticking = false; };
    window.addEventListener('scroll', () => {
      if(!ticking){ ticking = true; requestAnimationFrame(upd); }
    }, {passive:true});
    window.addEventListener('resize', upd, {passive:true});
    btn.addEventListener('click', () => window.scrollTo({top:0, behavior:'smooth'}));
    upd();
  })();

  const params = new URLSearchParams(location.search);
  state.section = data.menu.find(m=>m.id===params.get('section'))?.id || 'guide';
  state.selectedProvince = provinceById(params.get('province'))?.id || 'YN';
  state.currentBook = data.books.find(b=>b.id===params.get('book'))?.id || null;
  render();
  if(location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
