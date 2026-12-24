# Fase 2: cuentas, ligas, anotadores, suscripción, competencias, equipos y jugadores

Estado: **a la mitad**. El backend está hecho; faltan la app y las pantallas, que esperan la aprobación del diseño.

## Hecho

| Qué | Cómo |
|---|---|
| Crear liga | `create_organization`: quien la crea es organizador. Solo su primera liga tiene prueba de 30 días |
| Invitar anotadores | `create_invitation` devuelve un código de un solo uso, válido 7 días. Con correo, solo ese correo puede usarlo y lo ve con `my_invitations` |
| Revocar anotadores | Fase 1 |
| Suscripción | Estados y activación manual (fase 1); `my_leagues` indica si la liga admite cambios |
| Competencias, categorías | Tablas con RLS (fase 1) |
| Equipos y jugadores | RLS y `add_player_to_team` |
| Fotos de jugadores | Almacenamiento privado por liga |
| Borrar cuenta | `account_deletion_preview`, `transfer_league` y Edge Function `delete-account` |

## Falta

- Proyecto Expo, tema, inicio de sesión con código por correo y todas las pantallas.
- Ejecutar en Supabase real (requiere Docker). La Edge Function `index.ts` no se ha ejecutado; solo se probó su lógica (`handler.ts`).

## Cómo verificar

```powershell
npm test
```

```powershell
npm run typecheck
```

## Decisiones para revisar

- La invitación por correo **no envía** un correo: el organizador comparte el código, o el invitado la ve al entrar con ese correo.
- Las ligas adicionales de un mismo organizador nacen en solo lectura hasta que se activen.
- Transferir una liga exige que el nuevo organizador ya sea anotador activo de ella.
- El correo de inicio de sesión necesitará un proveedor de envío antes de publicar.
