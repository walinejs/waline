import React, { useEffect } from 'react';
import { useSelector } from 'react-redux';

import { getAdminLoginUrl } from '../utils/login-redirect.js';

export default function Access(props) {
  const user = useSelector((state) => state.user);

  useEffect(() => {
    const meta = props.meta ?? {};
    const basename = props.basename ?? '';
    const emptyUser = user?.id == null;
    if (emptyUser) {
      location.href = getAdminLoginUrl(location);
      return;
    }

    const noPermission = meta.auth ? meta.auth !== user.type : false;

    if (noPermission) {
      location.href = `${basename}/ui/profile`;
    }
  }, [user, props.meta, props.basename]);

  return user && (!props.meta?.auth || props.meta.auth === user.type) ? props.children : null;
}
