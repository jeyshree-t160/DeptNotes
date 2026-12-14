const BASE_FIELD =
  'dept-field w-full rounded-xl border border-fieldborder bg-field py-2.5 text-sm text-fieldtext placeholder:text-fieldplaceholder transition duration-150 focus:border-[#22D3EE] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]/30 disabled:cursor-not-allowed disabled:opacity-60';

export function Input({
  id,
  label,
  helperText,
  error,
  leftSlot,
  rightSlot,
  className = '',
  ...props
}) {
  const paddingClasses = `${leftSlot ? 'pl-10' : 'pl-3.5'} ${rightSlot ? 'pr-10' : 'pr-3.5'}`;

  return (
    <div>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-primary">
          {label}
        </label>
      )}
      <div className="relative">
        {leftSlot && (
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3.5 text-fieldplaceholder">
            {leftSlot}
          </div>
        )}
        <input
          id={id}
          className={`${BASE_FIELD} ${paddingClasses} ${
            error ? 'border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/30' : ''
          } ${className}`}
          aria-invalid={error ? 'true' : undefined}
          {...props}
        />
        {rightSlot && (
          <div className="absolute inset-y-0 right-0 z-10 flex items-center pr-2.5">
            {rightSlot}
          </div>
        )}
      </div>
      {error && <p className="mt-1 text-xs font-medium text-[#EF4444]">{error}</p>}
      {!error && helperText && <p className="mt-1 text-xs text-secondary">{helperText}</p>}
    </div>
  );
}

export function Textarea({ id, label, helperText, error, className = '', ...props }) {
  return (
    <div>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-primary">
          {label}
        </label>
      )}
      <textarea
        id={id}
        className={`${BASE_FIELD} px-3.5 ${
          error ? 'border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/30' : ''
        } ${className}`}
        aria-invalid={error ? 'true' : undefined}
        {...props}
      />
      {error && <p className="mt-1 text-xs font-medium text-[#EF4444]">{error}</p>}
      {!error && helperText && <p className="mt-1 text-xs text-secondary">{helperText}</p>}
    </div>
  );
}

export function Select({ id, label, helperText, error, children, className = '', ...props }) {
  return (
    <div>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-primary">
          {label}
        </label>
      )}
      <select
        id={id}
        className={`${BASE_FIELD} px-3.5 ${
          error ? 'border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/30' : ''
        } ${className}`}
        aria-invalid={error ? 'true' : undefined}
        {...props}
      >
        {children}
      </select>
      {error && <p className="mt-1 text-xs font-medium text-[#EF4444]">{error}</p>}
      {!error && helperText && <p className="mt-1 text-xs text-secondary">{helperText}</p>}
    </div>
  );
}

export default Input;
