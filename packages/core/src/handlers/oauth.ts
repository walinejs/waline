import { WalineError } from '../error.js';
import type { OAuthAuthorizeInput, WalineContext } from '../types.js';
import { currentUser } from '../utils/auth.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { requiredCapability, requiredString, optionalString } from '../utils/validation.js';

export const createOAuthHandler = ({ models, random, services }: CoreRuntime) => ({
  async authorize(input: OAuthAuthorizeInput, ctx: WalineContext) {
    requiredString(input.code, 'code');
    optionalString(input.state, 'state');
    if (
      typeof input.type !== 'string' ||
      !/^[a-z][a-z0-9-]*$/u.test(input.type) ||
      !ctx.state.oauthServices?.some(({ name }) => name === input.type)
    ) {
      throw new WalineError('OAUTH_FAILED', 400);
    }
    const oauthService = requiredCapability(services.oauth, 'oauth');
    const tokenService = requiredCapability(services.token, 'token');
    const profile = await oauthService.authorize(input, ctx);

    const profileId: unknown = profile?.id;
    if (
      !profile ||
      !(
        (typeof profileId === 'string' && profileId.length > 0) ||
        (typeof profileId === 'number' && Number.isSafeInteger(profileId))
      ) ||
      ['email', 'name', 'url', 'avatar'].some(
        (key) =>
          profile[key as keyof typeof profile] !== undefined &&
          typeof profile[key as keyof typeof profile] !== 'string',
      )
    ) {
      throw new WalineError('OAUTH_FAILED', 400, undefined, profile);
    }

    const [linked] = await models.Users.select({
      [input.type]: String(profileId),
    });

    if (linked) {
      return { token: await tokenService.sign(linked.objectId), user: linked };
    }

    const user = currentUser(ctx);
    if (user) {
      const update = {
        [input.type]: String(profileId),
        ...(!user.avatar && profile.avatar ? { avatar: profile.avatar } : {}),
      };
      const [updated] = await models.Users.update(update, {
        objectId: user.objectId,
      });

      return { user: updated };
    }

    const count = models.Users.createAccount ? undefined : await models.Users.count();
    const passwordService = services.password;
    const data = {
      email: profile.email,
      display_name: profile.name,
      url: profile.url,
      avatar: profile.avatar,
      [input.type]: String(profileId),
      password: passwordService ? await passwordService.hash(String(random())) : undefined,
      type: count === 0 ? 'administrator' : 'guest',
    };
    const created = models.Users.createAccount
      ? await models.Users.createAccount(data)
      : await models.Users.add(data);
    if (!created) throw new WalineError('OAUTH_FAILED', 400);

    return {
      token: await tokenService.sign(created.objectId),
      user: created,
    };
  },
});
