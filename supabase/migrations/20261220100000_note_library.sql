-- Extend the existing client asset IDs. Keep the original IDs and media checks.
alter table private.moments
  drop constraint moments_theme_check,
  drop constraint moments_track_check,
  drop constraint moments_gif_check,
  add constraint moments_theme_check check (theme between 0 and 11),
  add constraint moments_track_check check (track in ('dawn','tide','luna','bloom','metro','rain')
    or track ~ '^spotify:[a-zA-Z0-9]{22}$' or track ~ '^catalog:[a-f0-9-]{36}$'),
  add constraint moments_gif_check check (gif in ('love','moon','mint','star','sun','cloud','bunny','flower')
    or gif ~ '^giphy:[A-Za-z0-9]{1,80}$');
