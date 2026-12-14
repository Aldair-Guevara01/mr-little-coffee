"use client";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, errorMessage } from "@/lib/api";
import { profileSchema } from "@/lib/auth-validation";
import { useAuth } from "@/hooks/useAuth";
import type { User } from "@/types/auth";
import { ProfileShell } from "./ProfileShell";
import { errorStyle, field, label, panel, primary, secondary, successStyle } from "@/components/auth/styles";

function Editor() {
  const { updateProfile } = useAuth();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const pending = useRef(false);
  const { register, reset, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema), defaultValues: { name: "", phone: "" } });
  useEffect(() => {
    const controller = new AbortController();
    api<{ user: User }>("/profile", { signal: controller.signal }).then(({ user }) => {
      if (controller.signal.aborted) return;
      reset({ name: user.name, phone: user.phone || "" }); setEmail(user.email);
    }).catch((failure: unknown) => { if (!controller.signal.aborted) setLoadError(errorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt, reset]);
  const submit = async (values: z.infer<typeof profileSchema>) => {
    if (pending.current) return;
    pending.current = true;
    setError(""); setSuccess(false);
    try { await updateProfile({ name: values.name, phone: values.phone || null }); reset(values); setSuccess(true); }
    catch (failure) { setError(errorMessage(failure)); }
    finally { pending.current = false; }
  };
  if (loading) return <p role="status">Cargando tus datos…</p>;
  if (loadError) return <div className="space-y-4"><p className={errorStyle} role="alert">{loadError}</p><button className={secondary} onClick={() => { setLoading(true); setLoadError(""); setAttempt(value => value + 1); }}>Reintentar</button></div>;
  return <form className={panel + " max-w-xl space-y-5"} onSubmit={event => void handleSubmit(submit)(event)} onChange={() => { setSuccess(false); setError(""); }} noValidate><h1 className="text-4xl">Editar mi perfil</h1>
    <label className={label} htmlFor="profile-name">Nombre completo<input className={field} id="profile-name" autoComplete="name" maxLength={100} disabled={isSubmitting} {...register("name")} aria-invalid={!!errors.name} aria-describedby={errors.name ? "profile-name-error" : undefined} /></label>
    {errors.name && <p id="profile-name-error" className="text-sm text-red-200" role="alert">{errors.name.message}</p>}
    <label className={label} htmlFor="profile-email">Correo electrónico<input className={field} id="profile-email" type="email" value={email} readOnly aria-describedby="email-help" /></label><p id="email-help" className="text-xs text-[#c8b9a8]">El correo no se puede modificar desde este formulario.</p>
    <label className={label} htmlFor="profile-phone">Teléfono (opcional)<input className={field} id="profile-phone" type="tel" autoComplete="tel" maxLength={25} disabled={isSubmitting} {...register("phone")} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "profile-phone-error" : undefined} /></label>
    {errors.phone && <p id="profile-phone-error" className="text-sm text-red-200" role="alert">{errors.phone.message}</p>}
    {error && <p className={errorStyle} role="alert">{error}</p>}{success && <p className={successStyle} role="status">Tus datos se guardaron correctamente.</p>}
    <button className={primary} disabled={isSubmitting}>{isSubmitting ? "Guardando…" : "Guardar cambios"}</button>
  </form>;
}
function PasswordEditor() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const pending = useRef(false);
  return <form className={panel + " mt-8 max-w-xl space-y-5"} onChange={() => { setSuccess(false); setError(""); }} onSubmit={async event => {
    event.preventDefault(); if (pending.current) return;
    const form = event.currentTarget, data = new FormData(form);
    const newPassword = String(data.get("newPassword"));
    setSuccess(false); setError("");
    if (newPassword.length < 8) { setError("Usa una contraseña de al menos 8 caracteres."); return; }
    if (newPassword !== data.get("confirm")) { setError("Las contraseñas nuevas no coinciden."); return; }
    if (new TextEncoder().encode(newPassword).length > 72) { setError("La contraseña no debe superar 72 bytes UTF-8."); return; }
    pending.current = true; setBusy(true);
    try { await api("/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: data.get("currentPassword"), newPassword }) }); form.reset(); setSuccess(true); }
    catch (failure) { setError(errorMessage(failure)); }
    finally { pending.current = false; setBusy(false); }
  }}><h2 className="text-3xl">Cambiar contraseña</h2><p id="change-password-help" className="text-sm text-[#c8b9a8]">Usa una contraseña propia del sitio de al menos 8 caracteres. Al guardarla se cerrarán tus otras sesiones.</p><fieldset disabled={busy} className="space-y-5">
    <PasswordField name="currentPassword" title="Contraseña actual" autoComplete="current-password" />
    <PasswordField name="newPassword" title="Nueva contraseña" autoComplete="new-password" minLength={8} />
    <PasswordField name="confirm" title="Repite la nueva contraseña" autoComplete="new-password" minLength={8} />
  </fieldset>{error && <p className={errorStyle} role="alert">{error}</p>}{success && <p className={successStyle} role="status">Contraseña actualizada. Las otras sesiones se cerraron.</p>}<button className={primary} disabled={busy}>{busy ? "Guardando…" : "Actualizar contraseña"}</button></form>;
}
function PasswordField({name,title,autoComplete,minLength}:{name:string;title:string;autoComplete:string;minLength?:number}) {
  const [visible,setVisible]=useState(false);
  const id=`change-password-${name}`;
  return <div><label className={label} htmlFor={id}>{title}</label><div className="relative mt-2"><input id={id} className={field+" pr-14"} name={name} type={visible?"text":"password"} autoComplete={autoComplete} required minLength={minLength} maxLength={72} aria-describedby={minLength?"change-password-help":undefined} /><button type="button" className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-[#d4ae6e] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d4ae6e]" aria-label={`${visible?"Ocultar":"Mostrar"} ${title.toLocaleLowerCase("es")}`} aria-controls={id} aria-pressed={visible} onClick={()=>setVisible(value=>!value)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg></button></div></div>;
}
export function ProfileEditor() { return <ProfileShell backToProfile><Editor /><PasswordEditor /></ProfileShell>; }
