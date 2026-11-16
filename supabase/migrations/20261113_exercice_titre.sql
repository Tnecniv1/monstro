-- Titre des exercices en texte (ex : « Les températures »), présent dans les livrets
-- en mise en page « sans cadres » (null sinon, ex : livret niveau sept).
-- Complète 20261112_exercices_texte.sql. Rempli par l'importeur de monstro-agent (src/importer.ts).
-- À exécuter une fois dans l'éditeur SQL Supabase ; rejouable sans risque (if not exists).

alter table public.exercice
  add column if not exists titre text;

comment on column public.exercice.titre is
  'Titre de l''exercice dans le livret (ex : « Les températures »), null s''il n''y en a pas';
comment on column public.exercice.numero is
  'Numéro de l''exercice dans la feuille = entrainement.ref_exo';
comment on column public.exercice.images is
  'Chemins des figures dans le bucket exercices : <feuille_id>/<numero>/<nom>.png ; le Markdown les cite par <nom>.png';

-- Vérification après exécution (doit renvoyer une ligne « titre | text ») :
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'exercice' and column_name = 'titre';

notify pgrst, 'reload schema';
