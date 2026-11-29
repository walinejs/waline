import de from '../../server/src/locales/de.json' with { type: 'json' };
import en from '../../server/src/locales/en.json' with { type: 'json' };
import es from '../../server/src/locales/es.json' with { type: 'json' };
import fr from '../../server/src/locales/fr.json' with { type: 'json' };
import id from '../../server/src/locales/id.json' with { type: 'json' };
import it from '../../server/src/locales/it.json' with { type: 'json' };
import ja from '../../server/src/locales/jp.json' with { type: 'json' };
import ko from '../../server/src/locales/ko-KR.json' with { type: 'json' };
import pt from '../../server/src/locales/pt-BR.json' with { type: 'json' };
import ru from '../../server/src/locales/ru.json' with { type: 'json' };
import vi from '../../server/src/locales/vi-VN.json' with { type: 'json' };
import zhCN from '../../server/src/locales/zh-CN.json' with { type: 'json' };
import zhTW from '../../server/src/locales/zh-TW.json' with { type: 'json' };

const messages = new Map<string, Record<string, string>>([
  ['de', de],
  ['en', en],
  ['en-us', en],
  ['es', es],
  ['es-mx', es],
  ['fr', fr],
  ['fr-fr', fr],
  ['id', id],
  ['id-id', id],
  ['it', it],
  ['it-it', it],
  ['ja', ja],
  ['ja-jp', ja],
  ['jp', ja],
  ['jp-jp', ja],
  ['ko', ko],
  ['ko-kr', ko],
  ['pt-br', pt],
  ['ru', ru],
  ['ru-ru', ru],
  ['vi', vi],
  ['vi-vn', vi],
  ['zh-cn', zhCN],
  ['zh-tw', zhTW],
]);

const fallback: Record<string, string> = en;

export const localizeError = (key: string, lang = 'en-us'): string => {
  const locale = messages.get(lang.toLowerCase());
  if (locale && Object.hasOwn(locale, key)) return locale[key];

  return Object.hasOwn(fallback, key) ? fallback[key] : key;
};
