'use strict';

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type !== 'collect-lms' || sender.id !== chrome.runtime.id || sender.tab) return;
  TuitLms.collect().then(
    (snapshot) => respond({snapshot}),
    (error) => respond({error: ['login', 'format'].includes(error.message) ? error.message : 'network'})
  );
  return true;
});
