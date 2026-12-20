/* API amallarining umumiy ro'yxati. Ilovalardagi nusxalar
   `node tools/sync-api-actions.js --write` bilan yangilanadi. */
(function (root) {
  var read = [
    'app_manifest',
    'app_tokens_list',
    'boost_channels',
    'boost_get',
    'boost_habits_list',
    'boost_list',
    'boost_push_key',
    'boost_stats',
    'day_summary_list',
    'db_export',
    'finance_export_xlsx',
    'finance_list',
    'get_activity_log',
    'get_data',
    'get_dict_data',
    'get_eng_settings',
    'get_mistake_snapshot',
    'get_mistakes',
    'get_quiz_results',
    'get_rus_settings',
    'get_structure',
    'get_topic',
    'get_topics',
    'get_wrong_snapshot',
    'health',
    'kirish_kodi_holati',
    'list_mistake_snapshots',
    'list_wrong_snapshots',
    'lms_schedule',
    'lms_status',
    'media_download',
    'media_list',
    'reja_file',
    'server_status',
    'sport_check_updates',
    'sport_get_all',
    'storage_bootstrap',
    'sync_meta',
    'telegram_cleaner_list',
    'telegram_schedule_list',
    'tts_audio',
    'tts_download',
    'userbot_avatar',
    'userbot_overview'
  ];

  /* Veb service worker POST kalitiga tana kirmaydi. Masalan, boost_get
     uchun id POST tanasida keladi va shuning uchun u bu ro'yxatda yo'q. */
  var cacheablePost = [
    'boost_channels',
    'boost_habits_list',
    'boost_list',
    'boost_stats',
    'media_list'
  ];

  /* Har doim yangi holat talab qiladigan yoki JSON bo'lmagan javoblar. */
  var nonCacheableRead = [
    'app_manifest',
    'app_tokens_list',
    'boost_push_key',
    'day_summary_list',
    'db_export',
    'finance_export_xlsx',
    'finance_list',
    'health',
    'kirish_kodi_holati',
    'media_download',
    'reja_file',
    'server_status',
    'sport_check_updates',
    'sync_meta',
    'telegram_cleaner_list',
    'telegram_schedule_list',
    'tts_audio',
    'tts_download',
    'userbot_avatar',
    'userbot_overview'
  ];

  /* Ilgari qurilma keshi POST tanasini hisobga olmagan. Eski yozuvni
     faqat natijasi so'rov tanasiga bog'liq bo'lmagan GET uchun ishlatamiz. */
  var legacyCacheRead = [
    'get_activity_log',
    'get_data',
    'get_dict_data',
    'get_eng_settings',
    'get_mistake_snapshot',
    'get_mistakes',
    'get_quiz_results',
    'get_rus_settings',
    'get_structure',
    'get_topic',
    'get_topics',
    'get_wrong_snapshot',
    'list_mistake_snapshots',
    'list_wrong_snapshots',
    'lms_schedule',
    'lms_status',
    'sport_get_all',
    'storage_bootstrap'
  ];

  /* Maxfiy ma'lumotlar yoki onlayn xizmatga bog'langan amallarni
     qurilmadagi oflayn navbatga yozmaymiz. */
  var onlineOnlyWrite = [
    'accent_feedback',
    'anon_pair',
    'anon_reply',
    'anon_retry',
    'app_token_revoke',
    'boost_push_test',
    'day_summary_delete',
    'day_summary_edit',
    'day_summary_save',
    'db_import',
    'finance_add',
    'finance_delete',
    'finance_import_humo',
    'finance_update',
    'instagram_reply',
    'kirish_kodi_ornatish',
    'lms_connect',
    'lms_disconnect',
    'lms_sync',
    'media_upload',
    'reja_upload',
    'save_app_icon',
    'shadow_analyze',
    'sport_save_exercise',
    'telegram_cleaner_connect',
    'telegram_cleaner_toggle',
    'telegram_schedule_cancel',
    'telegram_schedule_create',
    'translate_sentences',
    'userbot_account_cancel',
    'userbot_account_code',
    'userbot_account_password',
    'userbot_account_start',
    'userbot_autoread',
    'userbot_chat_action',
    'userbot_persona_save',
    'userbot_refresh',
    'userbot_toggle'
  ];

  root.READ_ACTIONS = read;
  root.CACHEABLE_POST_ACTIONS = cacheablePost;
  root.NON_CACHEABLE_READ_ACTIONS = nonCacheableRead;
  root.LEGACY_CACHE_READ_ACTIONS = legacyCacheRead;
  root.ONLINE_ONLY_WRITE_ACTIONS = onlineOnlyWrite;
})(typeof self !== 'undefined' ? self : this);
