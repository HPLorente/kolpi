import { useMutation, useQuery } from "convex/react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Gift,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { AppShell } from "../components/AppShell";
import {
  BENEFIT_ICON_OPTIONS,
  type BenefitIconKey,
  getBenefitIcon,
} from "../lib/benefitIcons";
import { extractErrorMessage } from "../lib/format";

interface FormState {
  mode: "create" | "edit";
  benefitId?: Id<"memberBenefits">;
  title: string;
  badgeText: string;
  description: string;
  icon: BenefitIconKey;
  isActive: boolean;
}

const EMPTY_CREATE_FORM: FormState = {
  mode: "create",
  title: "",
  badgeText: "",
  description: "",
  icon: "percent",
  isActive: true,
};

export function BenefitsManagePage() {
  const data = useQuery(api.benefits.listAllBenefits);
  const createBenefit = useMutation(api.benefits.createBenefit);
  const updateBenefit = useMutation(api.benefits.updateBenefit);
  const toggleBenefitActive = useMutation(api.benefits.toggleBenefitActive);
  const moveBenefitOrder = useMutation(api.benefits.moveBenefitOrder);
  const deleteBenefit = useMutation(api.benefits.deleteBenefit);
  const seedStarterBenefits = useMutation(api.benefits.seedStarterBenefits);

  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const openCreateForm = () => {
    setFeedback(null);
    setConfirmDeleteId(null);
    setForm({ ...EMPTY_CREATE_FORM });
  };

  const openEditForm = (benefit: {
    _id: Id<"memberBenefits">;
    title: string;
    description: string;
    badgeText: string | null;
    icon: BenefitIconKey;
    isActive: boolean;
  }) => {
    setFeedback(null);
    setConfirmDeleteId(null);
    setForm({
      mode: "edit",
      benefitId: benefit._id,
      title: benefit.title,
      badgeText: benefit.badgeText ?? "",
      description: benefit.description,
      icon: benefit.icon,
      isActive: benefit.isActive,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFeedback(null);

    const title = form.title.trim();
    const description = form.description.trim();
    const badgeText = form.badgeText.trim();

    if (title.length < 2 || title.length > 80) {
      setFeedback({
        type: "error",
        text: "Benefit title must be between 2 and 80 characters.",
      });
      return;
    }
    if (description.length < 5 || description.length > 240) {
      setFeedback({
        type: "error",
        text: "Description must be between 5 and 240 characters.",
      });
      return;
    }
    if (badgeText.length > 30) {
      setFeedback({
        type: "error",
        text: "Highlight badge must be 30 characters or fewer.",
      });
      return;
    }

    setSaving(true);
    try {
      if (form.mode === "create") {
        await createBenefit({
          title,
          description,
          badgeText: badgeText || undefined,
          icon: form.icon,
        });
        setFeedback({
          type: "success",
          text: `"${title}" was added to member benefits.`,
        });
      } else if (form.benefitId) {
        await updateBenefit({
          benefitId: form.benefitId,
          title,
          description,
          badgeText: badgeText || undefined,
          icon: form.icon,
          isActive: form.isActive,
        });
        setFeedback({
          type: "success",
          text: `"${title}" was updated.`,
        });
      }
      setForm(null);
    } catch (err) {
      setFeedback({
        type: "error",
        text: extractErrorMessage(err, "Could not save benefit."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSeedStarters = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      const result = await seedStarterBenefits({});
      if (result.inserted > 0) {
        setFeedback({
          type: "success",
          text: `Loaded ${result.inserted} starter benefits. You can customize or hide any of them below.`,
        });
      } else {
        setFeedback({
          type: "success",
          text: "Benefits are already populated.",
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: extractErrorMessage(err, "Could not load starter benefits."),
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleToggle = async (
    benefitId: Id<"memberBenefits">,
    title: string,
  ) => {
    setBusyId(benefitId);
    setFeedback(null);
    try {
      const res = await toggleBenefitActive({ benefitId });
      setFeedback({
        type: "success",
        text: res.isActive
          ? `"${title}" is now visible to members.`
          : `"${title}" is now hidden from members.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: extractErrorMessage(err, "Could not update benefit visibility."),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (
    benefitId: Id<"memberBenefits">,
    direction: "up" | "down",
  ) => {
    setBusyId(benefitId);
    setFeedback(null);
    try {
      await moveBenefitOrder({ benefitId, direction });
    } catch (err) {
      setFeedback({
        type: "error",
        text: extractErrorMessage(err, "Could not reorder benefit."),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (
    benefitId: Id<"memberBenefits">,
    title: string,
  ) => {
    setBusyId(benefitId);
    setFeedback(null);
    try {
      await deleteBenefit({ benefitId });
      setConfirmDeleteId(null);
      if (form?.benefitId === benefitId) {
        setForm(null);
      }
      setFeedback({
        type: "success",
        text: `"${title}" was removed.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: extractErrorMessage(err, "Could not delete benefit."),
      });
    } finally {
      setBusyId(null);
    }
  };

  const benefits = data?.benefits ?? [];

  return (
    <AppShell
      title="Member Benefits"
      subtitle="Configure the perks shown on member passes and player registration"
    >
      {/* Top Action & Stats Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-emerald-800">
            <Eye className="h-3.5 w-3.5" />
            Active: {data?.counts.active ?? 0}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200/80 px-3 py-1.5 text-slate-700">
            <EyeOff className="h-3.5 w-3.5" />
            Hidden: {data?.counts.hidden ?? 0}
          </span>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          Add Benefit
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`mt-4 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Inline Create / Edit Form */}
      {form && (
        <section className="mt-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-emerald-600/25 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              {form.mode === "create"
                ? "Add Member Benefit"
                : "Edit Member Benefit"}
            </h2>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close form"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="benefit-title"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Benefit Title
                </label>
                <input
                  id="benefit-title"
                  type="text"
                  maxLength={80}
                  value={form.title}
                  onChange={(e) =>
                    setForm((prev) =>
                      prev ? { ...prev, title: e.target.value } : prev,
                    )
                  }
                  placeholder="Member Court & Open-Play Rate"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="benefit-badge"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Highlight Tag{" "}
                  <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id="benefit-badge"
                  type="text"
                  maxLength={30}
                  value={form.badgeText}
                  onChange={(e) =>
                    setForm((prev) =>
                      prev ? { ...prev, badgeText: e.target.value } : prev,
                    )
                  }
                  placeholder="e.g. Play 10, Get 1 Free"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="benefit-description"
                className="block text-sm font-semibold text-slate-700"
              >
                Description
              </label>
              <textarea
                id="benefit-description"
                rows={3}
                maxLength={240}
                value={form.description}
                onChange={(e) =>
                  setForm((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev,
                  )
                }
                placeholder="Explain how registered members claim or enjoy this perk at the court desk."
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                required
              />
              <p className="mt-1 text-right text-xs text-slate-400">
                {form.description.trim().length}/240
              </p>
            </div>

            <div>
              <span className="block text-sm font-semibold text-slate-700">
                Icon
              </span>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {BENEFIT_ICON_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const selected = form.icon === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() =>
                        setForm((prev) =>
                          prev ? { ...prev, icon: opt.key } : prev,
                        )
                      }
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-semibold transition ${
                        selected
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-600/20"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {form.mode === "edit" && (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((prev) =>
                      prev ? { ...prev, isActive: e.target.checked } : prev,
                    )
                  }
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Visible to members on their pass &amp; registration</span>
              </label>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    {form.mode === "create" ? "Save Benefit" : "Update Benefit"}
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Benefits List */}
      {data === undefined ? (
        <div className="mt-5 space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200"
            />
          ))}
        </div>
      ) : benefits.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Gift className="mx-auto h-10 w-10 text-emerald-600/70" />
          <p className="mt-3 text-base font-bold text-slate-900">
            No member benefits configured yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Start with our 4 simple pickleball club perks (Member Rate, Free
            Paddle &amp; Ball Rental, Loyalty Stamp Card, and Monthly Guest
            Pass) or create your own.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedStarters}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-60"
            >
              {seeding ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Load 4 Starter Benefits
            </button>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              Create Custom Benefit
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {benefits.map((benefit, index) => {
            const Icon = getBenefitIcon(benefit.icon as BenefitIconKey);
            const isBusy = busyId === benefit._id;
            const confirmingDelete = confirmDeleteId === benefit._id;

            return (
              <article
                key={benefit._id}
                className={`rounded-2xl bg-white p-4 shadow-xs ring-1 transition sm:p-5 ${
                  benefit.isActive
                    ? "ring-slate-200/90"
                    : "bg-slate-50/80 ring-slate-200/70"
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <span
                    className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      benefit.isActive
                        ? "bg-emerald-700 text-white"
                        : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-400">
                        #{index + 1}
                      </span>
                      <h3
                        className={`text-base font-bold ${
                          benefit.isActive ? "text-slate-900" : "text-slate-500"
                        }`}
                      >
                        {benefit.title}
                      </h3>
                      {benefit.badgeText && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            benefit.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {benefit.badgeText}
                        </span>
                      )}
                      <span
                        className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          benefit.isActive
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                            : "bg-slate-200/80 text-slate-600"
                        }`}
                      >
                        {benefit.isActive ? "Active" : "Hidden"}
                      </span>
                    </div>

                    <p
                      className={`mt-1.5 text-sm leading-relaxed ${
                        benefit.isActive ? "text-slate-600" : "text-slate-500"
                      }`}
                    >
                      {benefit.description}
                    </p>
                  </div>
                </div>

                {/* Action Row */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy || index === 0}
                      onClick={() => handleMove(benefit._id, "up")}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label={`Move ${benefit.title} up`}
                      title="Move up"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || index === benefits.length - 1}
                      onClick={() => handleMove(benefit._id, "down")}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label={`Move ${benefit.title} down`}
                      title="Move down"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggle(benefit._id, benefit.title)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      {benefit.isActive ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Show
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        openEditForm({
                          _id: benefit._id,
                          title: benefit.title,
                          description: benefit.description,
                          badgeText: benefit.badgeText,
                          icon: benefit.icon as BenefitIconKey,
                          isActive: benefit.isActive,
                        })
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>

                    {confirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleDelete(benefit._id, benefit.title)
                          }
                          className="inline-flex h-9 items-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            "Confirm Delete"
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(benefit._id)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-rose-600 transition hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
