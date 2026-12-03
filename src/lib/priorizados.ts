/**
 * Los predios priorizados para Ley del Árbol: la misma lista que usa Directivo en
 * la intranet (`PRIORIZADOS_EXCEL` de Intranet-AE/lib/ley-arbol-avance.ts, el
 * Excel «Ley del Árbol_avances» de Natalia, 2-dic-2026). Lista MANUAL y
 * provisional: cuando la priorización viva en la base, las dos sobran.
 * El orden es el del Excel.
 */
export const PRIORIZADOS: string[] = [
  '83c74d23-b969-497a-a5d5-6cccdf8205cb',
  'd63d3607-7f0a-4a96-b727-7b9a7fac63bd',
  'a78616f4-58eb-47d0-a662-f138dc238c26',
  '9d522ae0-1e46-44d4-a2bd-67535029e06f',
  'b5570e51-8b2e-4f35-9e0a-bc2ddd2e23a5',
  'eec3f6a3-4a6d-4052-b067-cb1208280380',
  '0c087a52-81d2-402b-a492-2b53fecc0d45',
  '3ee9f399-0d21-4c9a-ad10-ecdc425dd328',
  '49f8e054-4f43-44e0-9c54-44f135d4247b',
  '90a981ff-a79d-498c-ab68-6cd8b2ab83d8',
  '7447c4b8-c90f-4b1b-8c57-1598ac135582',
  'db675391-af5a-402d-88b7-76d77a6ae007',
  '7bb3bcf5-910c-416d-8cc7-817e7d097034',
  '4517638e-d056-4153-a67a-483ba9fa673b',
  '8d3fba60-701c-40ac-be5e-4fa5dd177e06',
  '6d7b0d60-f93c-4997-ac1f-8af16efc32b0',
  '053076b5-749e-4d16-868b-1a4866a3a769',
  '8de9482e-7973-4a20-84ed-2f47731954d4',
  'b35b71c8-3aed-47c0-8560-78850760135e',
  '16190627-ec70-4468-922c-b766c2ff5797',
  'd52cca8e-7336-4126-b1fa-278118e7c1c3',
  '4a0dbb7a-c661-4f37-bd72-6167c59c26cb',
  'dd19d720-346b-4c61-934e-46e2a0df035e',
  'f8e6e2ad-8709-4fc3-863b-d810b8758954',
  '162cb9df-db4e-4b9b-ad40-2601ecef6822',
  '7afa36c9-0f38-4b2e-8caa-a06e63237c9b',
  '86016236-de66-4a6d-a105-93662c417bbf',
]

const conjunto = new Set(PRIORIZADOS)
export const esPriorizado = (predioId: string | null | undefined) => !!predioId && conjunto.has(predioId)
