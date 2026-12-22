/* Tools → Kitoblarim. Har bir kitobning alohida manzili bor. */
(function () {
  'use strict';

  function header(title, back, count) {
    var shelfView = back === 'tools';
    return '<header class="topbar' + (shelfView ? ' my-books-shelf-head' : '') + '"><button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
      App.arg({ v: back }) + '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span>' +
      '</button><h1>' + App.esc(title) + '</h1>' +
      (shelfView && count !== undefined ? '<span class="my-books-count">' + count + ' ta kitob</span>' : '') + '</header>';
  }

  function cover(book) {
    var image = typeof book.cover === 'string' && book.cover.startsWith('data:image/jpeg;base64,')
      ? '<img src="' + App.esc(book.cover) + '" alt="' + App.esc(book.title) + ' muqovasi" decoding="async">'
      : '<span data-icon="book" data-icon-size="34" aria-hidden="true"></span>';
    return '<div class="my-book-cover">' + image + '</div>';
  }

  function shelf(books) {
    return '<ul class="my-books-grid">' + books.map(function (book) {
      return '<li><a class="my-book-card" href="#/tools/book?id=' + encodeURIComponent(book.id) + '">' +
        cover(book) + '<span class="my-book-label"><span class="my-book-title">' + App.esc(book.title) +
        '</span><span class="my-book-author">' + App.esc(book.author || 'Muallif ko‘rsatilmagan') + '</span></span></a></li>';
    }).join('') + '</ul>';
  }

  function bookPage(book) {
    var facts = [
      ['Muallif', book.author || 'Ko‘rsatilmagan'], ['Janr', book.genre], ['Til', book.language], ['Holati', 'O‘qilgan'],
    ].filter(function (fact) { return Boolean(fact[1]); });
    return '<article class="my-book-detail"><aside class="my-book-sidebar">' +
      cover(book) + '<dl class="my-book-facts">' + facts.map(function (fact) {
        return '<div><dt>' + fact[0] + '</dt><dd>' + App.esc(fact[1]) + '</dd></div>';
      }).join('') + '</dl></aside><section class="my-book-info"><h2>Kitob haqida</h2><p>' +
      App.esc(book.description || 'Tavsif qo‘shilmagan.') + '</p>' +
      (typeof book.reference === 'string' && book.reference.startsWith('https://')
        ? '<a class="my-book-source" href="' + App.esc(book.reference) +
          '" target="_blank" rel="noopener noreferrer">Kitob ma’lumotlari manbasi</a>' : '') +
      '</section></article>';
  }

  async function render(page, bookId) {
    var detail = bookId !== null;
    var back = detail ? 'tools/books' : 'tools';
    page.innerHTML = header('Kitoblarim', back) + '<div class="load-wrap"><div class="spinner" role="status" aria-label="Yuklanmoqda"></div></div>';
    App.icons(page);
    var loading = page.querySelector('.load-wrap');
    try {
      var result = await App.call('my_books_list');
      if (!loading.isConnected) return;
      var books = result.books || [];
      var book = detail ? books.find(function (item) { return item.id === bookId; }) : null;
      var content = book ? bookPage(book) : !detail && books.length ? shelf(books) :
        App.empty({ icon: 'book', title: detail ? 'Kitob topilmadi' : 'Kitoblar hali qo‘shilmagan' });
      page.innerHTML = header(book ? book.title : 'Kitoblarim', back, books.length) + content;
    } catch (error) {
      if (!loading.isConnected) return;
      page.innerHTML = header('Kitoblarim', back) + App.empty({
        icon: 'book', title: 'Kitoblar yuklanmadi',
        text: 'Ulanishni tekshirib, yana urinib ko‘ring.',
      }) + '<div class="my-books-retry"><button type="button" class="btn sec" data-act="myBooksRetry">Qayta yuklash</button></div>';
    }
    App.icons(page);
  }

  App.actions.myBooksRetry = function () { App.reload(); };
  App.view('tools/books', {
    title: 'Kitoblarim', nav: 'tools',
    render: function (page) { return render(page, null); },
  });
  App.view('tools/book', {
    title: 'Kitoblarim', nav: 'tools',
    render: function (page, params) { return render(page, params.id || ''); },
  });
})();
