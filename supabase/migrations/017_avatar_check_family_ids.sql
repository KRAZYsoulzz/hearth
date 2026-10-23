alter table public.people drop constraint if exists people_avatar_check;

alter table public.people add constraint people_avatar_check
  check (avatar in ('man','woman','boy','girl','bear','dog','cat','bunny','gage','alexa','lilah','star','flower','sun','sprout','katie','pop','lolly','granny','elby','bart','sassy'));
