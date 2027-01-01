CREATE TABLE wl_site (
  id serial PRIMARY KEY,
  site_id varchar(64) NOT NULL UNIQUE,
  name varchar(255) NOT NULL,
  url text,
  created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP
);

CREATE SEQUENCE wl_comment_seq;

CREATE TABLE wl_comment (
  id int check (id > 0) NOT NULL DEFAULT NEXTVAL ('wl_comment_seq'),
  site_id varchar(64) NOT NULL DEFAULT 'default',
  user_id int DEFAULT NULL,
  comment text,
  anchor text,
  inserted_at timestamp(0) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ip varchar(100) DEFAULT '',
  link varchar(255) DEFAULT NULL,
  mail varchar(255) DEFAULT NULL,
  nick varchar(255) DEFAULT NULL,
  pid int DEFAULT NULL,
  rid int DEFAULT NULL,
  sticky numeric DEFAULT NULL,
  status varchar(50) NOT NULL DEFAULT '',
  "like" int DEFAULT NULL,
  ua text,
  identifier varchar(255) DEFAULT NULL,
  created_at timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ;

CREATE INDEX wl_comment_site_identifier ON wl_comment (site_id, identifier);
CREATE INDEX wl_comment_site_thread ON wl_comment (site_id, rid, identifier, status);


CREATE SEQUENCE wl_thread_seq;

CREATE TABLE wl_thread (
  id int check (id > 0) NOT NULL DEFAULT NEXTVAL ('wl_thread_seq'),
  site_id varchar(64) NOT NULL DEFAULT 'default',
  url text,
  title text,
  time int DEFAULT NULL,
  reaction0 int DEFAULT NULL,
  reaction1 int DEFAULT NULL,
  reaction2 int DEFAULT NULL,
  reaction3 int DEFAULT NULL,
  reaction4 int DEFAULT NULL,
  reaction5 int DEFAULT NULL,
  reaction6 int DEFAULT NULL,
  reaction7 int DEFAULT NULL,
  reaction8 int DEFAULT NULL,
  identifier varchar(255) NOT NULL DEFAULT '',
  created_at timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ;


CREATE UNIQUE INDEX wl_thread_site_identifier ON wl_thread (site_id, identifier);

CREATE SEQUENCE wl_users_seq;

CREATE TABLE wl_users (
  id int check (id > 0) NOT NULL DEFAULT NEXTVAL ('wl_users_seq'),
  display_name varchar(255) NOT NULL DEFAULT '',
  email varchar(255) NOT NULL DEFAULT '',
  password varchar(255) NOT NULL DEFAULT '',
  type varchar(50) NOT NULL DEFAULT '',
  label varchar(255) DEFAULT NULL,
  url varchar(255) DEFAULT NULL,
  avatar text DEFAULT NULL,
  github varchar(255) DEFAULT NULL,
  twitter varchar(255) DEFAULT NULL,
  facebook varchar(255) DEFAULT NULL,
  google varchar(255) DEFAULT NULL,
  weibo varchar(255) DEFAULT NULL,
  qq varchar(255) DEFAULT NULL,
  oidc varchar(255) DEFAULT NULL,
  huawei varchar(255) DEFAULT NULL,
  "2fa" varchar(32) DEFAULT NULL,
  created_at timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ;
