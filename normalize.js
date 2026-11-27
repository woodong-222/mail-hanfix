(function (root) {
  'use strict';

  var CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  var JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
  var JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

  function buildIndexMap(list) {
    var map = {};
    for (var i = 0; i < list.length; i++) map[list[i]] = i;
    return map;
  }

  var CHO_INDEX = buildIndexMap(CHO);
  var JUNG_INDEX = buildIndexMap(JUNG);
  var JONG_INDEX = buildIndexMap(JONG);
  var VOWEL_COMBINE = {
    'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ',
    'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ'
  };
  var JONG_COMBINE = {
    'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ',
    'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ', 'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ',
    'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ'
  };
  var JONG_SPLIT = {
    'ㄳ': ['ㄱ', 'ㅅ'], 'ㄵ': ['ㄴ', 'ㅈ'], 'ㄶ': ['ㄴ', 'ㅎ'],
    'ㄺ': ['ㄹ', 'ㄱ'], 'ㄻ': ['ㄹ', 'ㅁ'], 'ㄼ': ['ㄹ', 'ㅂ'],
    'ㄽ': ['ㄹ', 'ㅅ'], 'ㄾ': ['ㄹ', 'ㅌ'], 'ㄿ': ['ㄹ', 'ㅍ'],
    'ㅀ': ['ㄹ', 'ㅎ'], 'ㅄ': ['ㅂ', 'ㅅ']
  };

  function isCho(value) {
    return CHO_INDEX[value] !== undefined;
  }

  function isJung(value) {
    return JUNG_INDEX[value] !== undefined;
  }

  function isJong(value) {
    return value !== '' && JONG_INDEX[value] !== undefined;
  }

  function composeSyllable(cho, jung, jong) {
    return String.fromCharCode(0xAC00 + (CHO_INDEX[cho] * 21 + JUNG_INDEX[jung]) * 28 + (jong ? JONG_INDEX[jong] : 0));
  }

  function composeCompatibilityJamo(value) {
    var result = '';
    var cho = '';
    var jung = '';
    var jong = '';

    for (var i = 0; i < value.length; i++) {
      var ch = value.charAt(i);
      var next = value.charAt(i + 1);

      if (isCho(ch)) {
        if (cho && jung) {
          if (jong) {
            var combinedJong = JONG_COMBINE[jong + ch];
            if (combinedJong && !isJung(next)) {
              jong = combinedJong;
              continue;
            }
            result += composeSyllable(cho, jung, jong);
            cho = ch;
            jung = '';
            jong = '';
            continue;
          }
          if (isJung(next)) {
            result += composeSyllable(cho, jung, '');
            cho = ch;
            jung = '';
            continue;
          }
          if (isJong(ch)) {
            jong = ch;
            continue;
          }
          result += composeSyllable(cho, jung, '');
        } else if (cho) {
          result += cho;
        }
        cho = ch;
        jung = '';
        jong = '';
        continue;
      }

      if (isJung(ch)) {
        if (!cho) {
          result += ch;
        } else if (!jung) {
          jung = ch;
        } else if (VOWEL_COMBINE[jung + ch]) {
          jung = VOWEL_COMBINE[jung + ch];
        } else if (jong) {
          var split = JONG_SPLIT[jong];
          if (split) {
            result += composeSyllable(cho, jung, split[0]);
            cho = split[1];
          } else {
            result += composeSyllable(cho, jung, '');
            cho = jong;
          }
          jung = ch;
          jong = '';
        } else {
          result += composeSyllable(cho, jung, '');
          cho = '';
          jung = '';
          result += ch;
        }
        continue;
      }

      if (isJong(ch) && !isCho(ch) && cho && jung && !jong) {
        var directSplit = JONG_SPLIT[ch];
        if (directSplit && isJung(next)) {
          result += composeSyllable(cho, jung, directSplit[0]);
          cho = directSplit[1];
          jung = '';
        } else {
          jong = ch;
        }
        continue;
      }

      if (cho && jung) result += composeSyllable(cho, jung, jong);
      else if (cho) result += cho;
      cho = '';
      jung = '';
      jong = '';
      result += ch;
    }

    if (cho && jung) result += composeSyllable(cho, jung, jong);
    else if (cho) result += cho;
    return result;
  }

  root.mailHanFixNormalizeKoreanName = function (value) {
    if (typeof value !== 'string') return value;
    return composeCompatibilityJamo(value.normalize('NFC'));
  };
})(globalThis);
