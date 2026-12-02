/* 測試用：把 @supabase/supabase-js 換成記憶體版假模組（node -r ./test/preload.js server.js） */
const Module = require('module'), path = require('path'), orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) {
  if (req === '@supabase/supabase-js') return path.join(__dirname, 'mock-supabase.js');
  return orig.call(this, req, ...rest);
};
