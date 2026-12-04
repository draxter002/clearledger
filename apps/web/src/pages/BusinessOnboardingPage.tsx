import { useEffect, useReducer } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  businessDetailsSchema,
  businessDraftInputSchema,
  businessSubmissionInputSchema,
} from '@clearledger/shared';
import type {
  BusinessDraftInput,
  BusinessOwnerInput,
  OnboardedBusiness,
} from '@clearledger/shared';
import {
  createBusinessDraft,
  getBusiness,
  submitBusiness,
  updateBusinessDraft,
} from '../api/businesses.js';
import { navigateTo } from '../router.js';
import styles from './BusinessOnboardingPage.module.css';

type DetailsForm = {
  legalName: string;
  country: string;
  taxId: string;
  industry: string;
  website: string;
  incorporatedOn: string;
  claimedRevenueUsd: string;
};

type OwnerForm = {
  name: string;
  dob: string;
  nationality: string;
  ownershipPct: string;
};

type WizardState = {
  step: 0 | 1 | 2;
  details: DetailsForm;
  owners: OwnerForm[];
  errors: Record<string, string>;
  draftId: string | null;
  loaded: boolean;
  savedMessage: string;
};

type WizardAction =
  | { type: 'set-detail'; field: keyof DetailsForm; value: string }
  | { type: 'set-owner'; index: number; field: keyof OwnerForm; value: string }
  | { type: 'add-owner' }
  | { type: 'remove-owner'; index: number }
  | { type: 'set-errors'; errors: Record<string, string> }
  | { type: 'go-to-step'; step: 0 | 1 | 2 }
  | { type: 'saved'; business: OnboardedBusiness }
  | { type: 'loaded'; business: OnboardedBusiness };

const emptyDetails: DetailsForm = {
  legalName: '',
  country: 'US',
  taxId: '',
  industry: '',
  website: '',
  incorporatedOn: '',
  claimedRevenueUsd: '',
};

function createInitialState(draftId?: string): WizardState {
  return {
    step: 0,
    details: emptyDetails,
    owners: [],
    errors: {},
    draftId: draftId ?? null,
    loaded: !draftId,
    savedMessage: '',
  };
}

function toDetailsInput(details: DetailsForm) {
  return {
    legalName: details.legalName,
    country: details.country,
    taxId: details.taxId,
    industry: details.industry,
    website: details.website.trim() || null,
    incorporatedOn: details.incorporatedOn || null,
    claimedRevenueUsd:
      details.claimedRevenueUsd.trim() === '' ? null : Number(details.claimedRevenueUsd),
  };
}

function toOwnerInput(owner: OwnerForm): BusinessOwnerInput {
  return {
    name: owner.name,
    dob: owner.dob || null,
    nationality: owner.nationality.trim() || null,
    ownershipPct: Number(owner.ownershipPct),
  };
}

function issuesToErrors(
  issues: Array<{ path: PropertyKey[]; message: string }>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : 'form';
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

function businessToForm(business: OnboardedBusiness): Pick<WizardState, 'details' | 'owners'> {
  return {
    details: {
      legalName: business.legalName,
      country: business.country,
      taxId: business.taxId,
      industry: business.industry,
      website: business.website ?? '',
      incorporatedOn: business.incorporatedOn ?? '',
      claimedRevenueUsd: business.claimedRevenueUsd?.toString() ?? '',
    },
    owners: business.owners.map((owner) => ({
      name: owner.name,
      dob: owner.dob ?? '',
      nationality: owner.nationality ?? '',
      ownershipPct: String(owner.ownershipPct),
    })),
  };
}

function reducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case 'set-detail':
      return {
        ...state,
        details: { ...state.details, [action.field]: action.value },
        errors: Object.fromEntries(
          Object.entries(state.errors).filter(([key]) => key !== action.field),
        ),
        savedMessage: '',
      };
    case 'set-owner':
      return {
        ...state,
        owners: state.owners.map((owner, index) =>
          index === action.index ? { ...owner, [action.field]: action.value } : owner,
        ),
        errors: Object.fromEntries(
          Object.entries(state.errors).filter(
            ([key]) => !key.startsWith(`owners.${action.index}.`),
          ),
        ),
        savedMessage: '',
      };
    case 'add-owner':
      return {
        ...state,
        owners: [...state.owners, { name: '', dob: '', nationality: '', ownershipPct: '' }],
        savedMessage: '',
      };
    case 'remove-owner':
      return {
        ...state,
        owners: state.owners.filter((_, index) => index !== action.index),
        errors: {},
        savedMessage: '',
      };
    case 'set-errors':
      return { ...state, errors: action.errors, savedMessage: '' };
    case 'go-to-step':
      return { ...state, step: action.step, errors: {}, savedMessage: '' };
    case 'saved':
      return { ...state, draftId: action.business.id, savedMessage: 'Draft saved.' };
    case 'loaded':
      return {
        ...state,
        ...businessToForm(action.business),
        draftId: action.business.id,
        loaded: true,
      };
  }
}

function taxIdLabel(country: string): string {
  if (country === 'US') return 'Employer Identification Number (EIN)';
  if (country === 'GB') return 'VAT registration number';
  if (country === 'IN') return 'Goods and Services Tax Identification Number (GSTIN)';
  return 'Tax identifier';
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function formatStatus(status: OnboardedBusiness['status']): string {
  return status.replace('_', ' ');
}

export function BusinessOnboardingPage({ businessId }: { businessId?: string }) {
  const [state, dispatch] = useReducer(reducer, businessId, createInitialState);
  const queryClient = useQueryClient();
  const draftQuery = useQuery({
    queryKey: ['businesses', 'detail', businessId],
    queryFn: () => getBusiness(businessId ?? ''),
    enabled: Boolean(businessId),
    retry: false,
  });

  useEffect(() => {
    if (draftQuery.data && !state.loaded) {
      dispatch({ type: 'loaded', business: draftQuery.data });
    }
  }, [draftQuery.data, state.loaded]);

  const saveMutation = useMutation({
    mutationFn: async (input: BusinessDraftInput) => {
      const currentId = state.draftId ?? businessId;
      return currentId ? updateBusinessDraft(currentId, input) : createBusinessDraft(input);
    },
    onSuccess: (business) => {
      dispatch({ type: 'saved', business });
      void queryClient.invalidateQueries({ queryKey: ['businesses'] });
    },
  });

  const submitMutation = useMutation({
    mutationFn: async (input: BusinessDraftInput) => {
      const currentId = state.draftId ?? businessId;
      const draft = currentId
        ? await updateBusinessDraft(currentId, input)
        : await createBusinessDraft(input);
      return submitBusiness(draft.id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['businesses'] });
      navigateTo('/businesses');
    },
  });

  const detailsInput = () => toDetailsInput(state.details);
  const ownersInput = (): BusinessOwnerInput[] => state.owners.map(toOwnerInput);
  const baseForm = () => ({ ...detailsInput(), owners: ownersInput() });

  function validateDetails(): boolean {
    const result = businessDetailsSchema.safeParse(detailsInput());
    if (!result.success) {
      dispatch({ type: 'set-errors', errors: issuesToErrors(result.error.issues) });
      return false;
    }
    dispatch({ type: 'set-errors', errors: {} });
    return true;
  }

  function validateForReview(): boolean {
    const result = businessSubmissionInputSchema.safeParse(baseForm());
    if (!result.success) {
      dispatch({ type: 'set-errors', errors: issuesToErrors(result.error.issues) });
      return false;
    }
    dispatch({ type: 'set-errors', errors: {} });
    return true;
  }

  function saveDraft(): void {
    const result = businessDraftInputSchema.safeParse(baseForm());
    if (!result.success) {
      dispatch({ type: 'set-errors', errors: issuesToErrors(result.error.issues) });
      return;
    }
    saveMutation.mutate(result.data);
  }

  function submitDraft(): void {
    const result = businessSubmissionInputSchema.safeParse(baseForm());
    if (!result.success) {
      dispatch({ type: 'set-errors', errors: issuesToErrors(result.error.issues) });
      return;
    }
    submitMutation.mutate(result.data);
  }

  const isMutating = saveMutation.isPending || submitMutation.isPending;
  const mutationError = saveMutation.error ?? submitMutation.error;
  const existingBusiness = draftQuery.data;

  if (businessId && draftQuery.isPending) {
    return (
      <p className={styles.notice} role="status">
        Loading saved business draft…
      </p>
    );
  }

  if (businessId && draftQuery.isError) {
    return (
      <section className={styles.page} aria-labelledby="draft-error-title">
        <div className={styles.error} role="alert">
          <h2 id="draft-error-title">Draft could not be loaded</h2>
          <p>{getErrorMessage(draftQuery.error)}</p>
          <button
            className={styles.secondaryButton}
            onClick={() => navigateTo('/businesses')}
            type="button"
          >
            Back to businesses
          </button>
        </div>
      </section>
    );
  }

  if (existingBusiness && existingBusiness.status !== 'draft') {
    return (
      <section className={styles.page} aria-labelledby="submitted-title">
        <div className={styles.panel}>
          <p className={styles.eyebrow}>Business profile</p>
          <h2 id="submitted-title">{existingBusiness.legalName}</h2>
          <p>
            This business is {formatStatus(existingBusiness.status)} and can no longer be edited
            here.
          </p>
          <button
            className={styles.secondaryButton}
            onClick={() => navigateTo('/businesses')}
            type="button"
          >
            Back to businesses
          </button>
        </div>
      </section>
    );
  }

  const errorFor = (path: string) => state.errors[path];
  const ownerError = errorFor('owners');

  return (
    <section className={styles.page} aria-labelledby="onboarding-title">
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Business onboarding</p>
          <h2 id="onboarding-title">
            {businessId ? 'Resume business draft' : 'Onboard a business'}
          </h2>
          <p>
            Capture the business profile and its beneficial owners before submitting for review.
          </p>
        </div>
        <button
          className={styles.textButton}
          onClick={() => navigateTo('/businesses')}
          type="button"
        >
          Back to businesses
        </button>
      </header>

      <ol className={styles.steps} aria-label="Onboarding progress">
        {['Business details', 'Owners', 'Review'].map((label, index) => (
          <li
            className={state.step === index ? styles.stepActive : ''}
            key={label}
            aria-current={state.step === index ? 'step' : undefined}
          >
            <span>{index + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      <div className={styles.panel}>
        {state.step === 0 && (
          <form
            className={styles.form}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (validateDetails()) dispatch({ type: 'go-to-step', step: 1 });
            }}
          >
            <div className={styles.sectionHeading}>
              <div>
                <h3>Business details</h3>
                <p>Required information can be saved as a draft before adding owners.</p>
              </div>
            </div>
            <div className={styles.fields}>
              <label className={styles.field} htmlFor="legal-name">
                Legal business name
                <input
                  aria-describedby={errorFor('legalName') ? 'legal-name-error' : undefined}
                  aria-invalid={Boolean(errorFor('legalName'))}
                  autoComplete="organization"
                  id="legal-name"
                  onChange={(event) =>
                    dispatch({ type: 'set-detail', field: 'legalName', value: event.target.value })
                  }
                  value={state.details.legalName}
                />
                {errorFor('legalName') && (
                  <span className={styles.fieldError} id="legal-name-error">
                    {errorFor('legalName')}
                  </span>
                )}
              </label>
              <label className={styles.field} htmlFor="country">
                Country code
                <input
                  aria-describedby={errorFor('country') ? 'country-error' : undefined}
                  aria-invalid={Boolean(errorFor('country'))}
                  autoComplete="country"
                  id="country"
                  maxLength={2}
                  onChange={(event) =>
                    dispatch({
                      type: 'set-detail',
                      field: 'country',
                      value: event.target.value.toUpperCase(),
                    })
                  }
                  placeholder="US"
                  value={state.details.country}
                />
                {errorFor('country') && (
                  <span className={styles.fieldError} id="country-error">
                    {errorFor('country')}
                  </span>
                )}
              </label>
              <label className={styles.field} htmlFor="tax-id">
                {taxIdLabel(state.details.country)}
                <input
                  aria-describedby={errorFor('taxId') ? 'tax-id-error' : undefined}
                  aria-invalid={Boolean(errorFor('taxId'))}
                  autoComplete="off"
                  id="tax-id"
                  onChange={(event) =>
                    dispatch({ type: 'set-detail', field: 'taxId', value: event.target.value })
                  }
                  placeholder={state.details.country === 'US' ? '12-3456789' : undefined}
                  value={state.details.taxId}
                />
                {errorFor('taxId') && (
                  <span className={styles.fieldError} id="tax-id-error">
                    {errorFor('taxId')}
                  </span>
                )}
              </label>
              <label className={styles.field} htmlFor="industry">
                Industry
                <input
                  aria-describedby={errorFor('industry') ? 'industry-error' : undefined}
                  aria-invalid={Boolean(errorFor('industry'))}
                  id="industry"
                  onChange={(event) =>
                    dispatch({ type: 'set-detail', field: 'industry', value: event.target.value })
                  }
                  value={state.details.industry}
                />
                {errorFor('industry') && (
                  <span className={styles.fieldError} id="industry-error">
                    {errorFor('industry')}
                  </span>
                )}
              </label>
              <label className={styles.field} htmlFor="website">
                Website <span className={styles.optional}>(optional)</span>
                <input
                  aria-describedby={errorFor('website') ? 'website-error' : undefined}
                  aria-invalid={Boolean(errorFor('website'))}
                  autoComplete="url"
                  id="website"
                  onChange={(event) =>
                    dispatch({ type: 'set-detail', field: 'website', value: event.target.value })
                  }
                  placeholder="https://example.com"
                  type="url"
                  value={state.details.website}
                />
                {errorFor('website') && (
                  <span className={styles.fieldError} id="website-error">
                    {errorFor('website')}
                  </span>
                )}
              </label>
              <label className={styles.field} htmlFor="incorporated-on">
                Incorporation date <span className={styles.optional}>(optional)</span>
                <input
                  aria-describedby={
                    errorFor('incorporatedOn') ? 'incorporated-on-error' : undefined
                  }
                  aria-invalid={Boolean(errorFor('incorporatedOn'))}
                  id="incorporated-on"
                  onChange={(event) =>
                    dispatch({
                      type: 'set-detail',
                      field: 'incorporatedOn',
                      value: event.target.value,
                    })
                  }
                  type="date"
                  value={state.details.incorporatedOn}
                />
                {errorFor('incorporatedOn') && (
                  <span className={styles.fieldError} id="incorporated-on-error">
                    {errorFor('incorporatedOn')}
                  </span>
                )}
              </label>
              <label className={styles.field} htmlFor="claimed-revenue">
                Claimed annual revenue (USD) <span className={styles.optional}>(optional)</span>
                <input
                  aria-describedby={
                    errorFor('claimedRevenueUsd') ? 'claimed-revenue-error' : undefined
                  }
                  aria-invalid={Boolean(errorFor('claimedRevenueUsd'))}
                  id="claimed-revenue"
                  min="0"
                  onChange={(event) =>
                    dispatch({
                      type: 'set-detail',
                      field: 'claimedRevenueUsd',
                      value: event.target.value,
                    })
                  }
                  step="0.01"
                  type="number"
                  value={state.details.claimedRevenueUsd}
                />
                {errorFor('claimedRevenueUsd') && (
                  <span className={styles.fieldError} id="claimed-revenue-error">
                    {errorFor('claimedRevenueUsd')}
                  </span>
                )}
              </label>
            </div>
            {errorFor('form') && (
              <p className={styles.formError} role="alert">
                {errorFor('form')}
              </p>
            )}
            <div className={styles.actions}>
              <button
                className={styles.secondaryButton}
                disabled={isMutating}
                onClick={saveDraft}
                type="button"
              >
                {saveMutation.isPending ? 'Saving…' : 'Save draft'}
              </button>
              <button className={styles.primaryButton} type="submit">
                Continue to owners
              </button>
            </div>
          </form>
        )}

        {state.step === 1 && (
          <div className={styles.form}>
            <div className={styles.sectionHeading}>
              <div>
                <h3>Owners</h3>
                <p>
                  Add each beneficial owner and their ownership percentage. Total ownership cannot
                  exceed 100%.
                </p>
              </div>
              <button
                className={styles.secondaryButton}
                onClick={() => dispatch({ type: 'add-owner' })}
                type="button"
              >
                Add owner
              </button>
            </div>
            {ownerError && (
              <p className={styles.formError} role="alert">
                {ownerError}
              </p>
            )}
            {state.owners.length === 0 && (
              <p className={styles.emptyOwners}>
                No owners added. Add at least one owner to continue to review.
              </p>
            )}
            <div className={styles.ownerList}>
              {state.owners.map((owner, index) => (
                <fieldset className={styles.ownerCard} key={index}>
                  <legend>Owner {index + 1}</legend>
                  <button
                    className={styles.removeButton}
                    onClick={() => dispatch({ type: 'remove-owner', index })}
                    type="button"
                    aria-label={`Remove owner ${index + 1}`}
                  >
                    Remove
                  </button>
                  <div className={styles.fields}>
                    <label className={styles.field} htmlFor={`owner-${index}-name`}>
                      Full name
                      <input
                        aria-describedby={
                          errorFor(`owners.${index}.name`) ? `owner-${index}-name-error` : undefined
                        }
                        aria-invalid={Boolean(errorFor(`owners.${index}.name`))}
                        autoComplete="name"
                        id={`owner-${index}-name`}
                        onChange={(event) =>
                          dispatch({
                            type: 'set-owner',
                            index,
                            field: 'name',
                            value: event.target.value,
                          })
                        }
                        value={owner.name}
                      />
                      {errorFor(`owners.${index}.name`) && (
                        <span className={styles.fieldError} id={`owner-${index}-name-error`}>
                          {errorFor(`owners.${index}.name`)}
                        </span>
                      )}
                    </label>
                    <label className={styles.field} htmlFor={`owner-${index}-dob`}>
                      Date of birth <span className={styles.optional}>(optional)</span>
                      <input
                        aria-describedby={
                          errorFor(`owners.${index}.dob`) ? `owner-${index}-dob-error` : undefined
                        }
                        aria-invalid={Boolean(errorFor(`owners.${index}.dob`))}
                        id={`owner-${index}-dob`}
                        onChange={(event) =>
                          dispatch({
                            type: 'set-owner',
                            index,
                            field: 'dob',
                            value: event.target.value,
                          })
                        }
                        type="date"
                        value={owner.dob}
                      />
                      {errorFor(`owners.${index}.dob`) && (
                        <span className={styles.fieldError} id={`owner-${index}-dob-error`}>
                          {errorFor(`owners.${index}.dob`)}
                        </span>
                      )}
                    </label>
                    <label className={styles.field} htmlFor={`owner-${index}-nationality`}>
                      Nationality{' '}
                      <span className={styles.optional}>(optional, 2-letter country code)</span>
                      <input
                        aria-describedby={
                          errorFor(`owners.${index}.nationality`)
                            ? `owner-${index}-nationality-error`
                            : undefined
                        }
                        aria-invalid={Boolean(errorFor(`owners.${index}.nationality`))}
                        id={`owner-${index}-nationality`}
                        maxLength={2}
                        onChange={(event) =>
                          dispatch({
                            type: 'set-owner',
                            index,
                            field: 'nationality',
                            value: event.target.value.toUpperCase(),
                          })
                        }
                        placeholder="US"
                        value={owner.nationality}
                      />
                      {errorFor(`owners.${index}.nationality`) && (
                        <span className={styles.fieldError} id={`owner-${index}-nationality-error`}>
                          {errorFor(`owners.${index}.nationality`)}
                        </span>
                      )}
                    </label>
                    <label className={styles.field} htmlFor={`owner-${index}-ownership`}>
                      Ownership percentage
                      <input
                        aria-describedby={
                          errorFor(`owners.${index}.ownershipPct`)
                            ? `owner-${index}-ownership-error`
                            : undefined
                        }
                        aria-invalid={Boolean(errorFor(`owners.${index}.ownershipPct`))}
                        id={`owner-${index}-ownership`}
                        max="100"
                        min="0.01"
                        onChange={(event) =>
                          dispatch({
                            type: 'set-owner',
                            index,
                            field: 'ownershipPct',
                            value: event.target.value,
                          })
                        }
                        step="0.01"
                        type="number"
                        value={owner.ownershipPct}
                      />
                      {errorFor(`owners.${index}.ownershipPct`) && (
                        <span className={styles.fieldError} id={`owner-${index}-ownership-error`}>
                          {errorFor(`owners.${index}.ownershipPct`)}
                        </span>
                      )}
                    </label>
                  </div>
                </fieldset>
              ))}
            </div>
            <div className={styles.actions}>
              <button
                className={styles.secondaryButton}
                onClick={() => dispatch({ type: 'go-to-step', step: 0 })}
                type="button"
              >
                Back
              </button>
              <button
                className={styles.secondaryButton}
                disabled={isMutating}
                onClick={saveDraft}
                type="button"
              >
                {saveMutation.isPending ? 'Saving…' : 'Save draft'}
              </button>
              <button
                className={styles.primaryButton}
                onClick={() => {
                  if (validateForReview()) dispatch({ type: 'go-to-step', step: 2 });
                }}
                type="button"
              >
                Review
              </button>
            </div>
          </div>
        )}

        {state.step === 2 && (
          <div className={styles.form}>
            <div className={styles.sectionHeading}>
              <div>
                <h3>Review and submit</h3>
                <p>Check the profile before sending it for compliance review.</p>
              </div>
            </div>
            <section className={styles.reviewSection} aria-labelledby="review-business-title">
              <h4 id="review-business-title">Business</h4>
              <dl className={styles.reviewGrid}>
                <div>
                  <dt>Legal name</dt>
                  <dd>{state.details.legalName}</dd>
                </div>
                <div>
                  <dt>Country</dt>
                  <dd>{state.details.country}</dd>
                </div>
                <div>
                  <dt>{taxIdLabel(state.details.country)}</dt>
                  <dd>{state.details.taxId}</dd>
                </div>
                <div>
                  <dt>Industry</dt>
                  <dd>{state.details.industry}</dd>
                </div>
                <div>
                  <dt>Website</dt>
                  <dd>{state.details.website || 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Incorporation date</dt>
                  <dd>{state.details.incorporatedOn || 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Claimed revenue (USD)</dt>
                  <dd>{state.details.claimedRevenueUsd || 'Not provided'}</dd>
                </div>
              </dl>
            </section>
            <section className={styles.reviewSection} aria-labelledby="review-owners-title">
              <h4 id="review-owners-title">Owners ({state.owners.length})</h4>
              <ul className={styles.reviewOwners}>
                {state.owners.map((owner, index) => (
                  <li key={`${owner.name}-${index}`}>
                    <strong>{owner.name}</strong>
                    <span>{owner.ownershipPct}% ownership</span>
                  </li>
                ))}
              </ul>
            </section>
            {errorFor('form') && (
              <p className={styles.formError} role="alert">
                {errorFor('form')}
              </p>
            )}
            {errorFor('owners') && (
              <p className={styles.formError} role="alert">
                {errorFor('owners')}
              </p>
            )}
            <div className={styles.actions}>
              <button
                className={styles.secondaryButton}
                onClick={() => dispatch({ type: 'go-to-step', step: 1 })}
                type="button"
              >
                Back
              </button>
              <button
                className={styles.secondaryButton}
                disabled={isMutating}
                onClick={saveDraft}
                type="button"
              >
                {saveMutation.isPending ? 'Saving…' : 'Save draft'}
              </button>
              <button
                className={styles.primaryButton}
                disabled={isMutating}
                onClick={submitDraft}
                type="button"
              >
                {submitMutation.isPending ? 'Submitting…' : 'Submit for review'}
              </button>
            </div>
          </div>
        )}

        {state.savedMessage && (
          <p className={styles.success} role="status">
            {state.savedMessage}
          </p>
        )}
        {mutationError && (
          <p className={styles.formError} role="alert">
            {getErrorMessage(mutationError)}
          </p>
        )}
      </div>
    </section>
  );
}
