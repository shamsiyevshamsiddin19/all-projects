'use strict';

const statusText = {
  disabled: 'Chrome’da LMS topshiriqlari va ballarini har 15 daqiqada tekshirishni yoqing.',
  waiting: 'Birinchi tekshiruv kutilmoqda.',
  ok: 'LMS ma’lumotlari yangilandi.',
  login: 'OneID’da faol sessiya topilmadi. LMS sinxronlashi kutmoqda.',
  format: 'LMS jadvali o‘zgargan. Oxirgi natija saqlandi.',
  network: 'LMS bilan aloqa bo‘lmadi. Keyingi tekshiruv avtomatik bajariladi.'
};

async function update(type) {
  const status = document.getElementById('status');
  const buttons = [...document.querySelectorAll('button')];
  buttons.forEach((button) => { button.disabled = true; });
  status.textContent = 'Tekshirilmoqda…';
  const result = await chrome.runtime.sendMessage({type}).catch(() => ({status: 'network'}));
  status.textContent = statusText[result?.status] || statusText.network;
  buttons.forEach((button) => {
    button.disabled = false;
    button.hidden = button.id === 'enable' ? result?.status !== 'disabled' : result?.status === 'disabled';
  });
}

document.querySelectorAll('button').forEach((button) => { button.onclick = () => update(button.id); });
update('read');
