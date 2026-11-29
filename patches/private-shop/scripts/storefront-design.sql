BEGIN;
CREATE TABLE IF NOT EXISTS public.storefront_design_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  mode text NOT NULL DEFAULT 'normal' CHECK (mode IN ('normal','private')),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);
ALTER TABLE public.storefront_design_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_design_settings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.storefront_design_settings TO service_role;
INSERT INTO public.storefront_design_settings(singleton,mode) VALUES (true,'normal') ON CONFLICT (singleton) DO NOTHING;
NOTIFY pgrst, 'reload schema';
COMMIT;
