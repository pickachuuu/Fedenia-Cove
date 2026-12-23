import { AlertDialog } from '@heroui/react/alert-dialog';
import { Button } from '@heroui/react/button';
import { FieldError } from '@heroui/react/field-error';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { Modal } from '@heroui/react/modal';
import { Tabs } from '@heroui/react/tabs';
import { moduleIcons } from '../../app/(staff)/module-icons';
import { StaffIcon } from '../../app/(staff)/staff-icon';
import tabs from '../../app/(staff)/staff-view-tabs.module.css';
import { TextField } from '@heroui/react/textfield';
import { useLayoutEffect, useRef, useState, type ReactNode, type ComponentProps } from 'react';
import { useDialogMotion } from './use-dialog-motion';
import s from './dialog.module.css';

export function useDraft<T extends object>(initial: T) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [discard, setDiscard] = useState(false);
  const lock = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  function update(patch: Partial<T>) {
    setError('');
    setDraft(current => ({ ...current, ...patch }));
  }
  async function submit(save: () => Promise<string | undefined>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      setError(await save() ?? '');
    } catch {
      setError('Couldn’t save changes. Try again.');
    } finally {
      setPending(false);
      lock.current = false;
    }
  }
  return { draft, update, form: { dirty, error, setError, pending, submit, discard, setDiscard } };
}

type FormState = ReturnType<typeof useDraft>['form'];
export type DialogActions = { close(): void; save(): Promise<string | undefined> };

export function useSteps(startOnReview = false) {
  const [step, setStep] = useState(startOnReview ? 3 : 0);
  const [reviewing, setReviewing] = useState(startOnReview);
  function go(index: number) {
    setStep(index);
    setReviewing(index === 3);
  }
  return { step, reviewing, go, edit(index: number) { setStep(index); setReviewing(true); } };
}

type Steps = ReturnType<typeof useSteps> & { labels: string[]; validate(index: number): string | undefined };

type Icon = keyof typeof moduleIcons | 'arrival' | 'departure' | 'clock' | 'maintenance' | 'edit';

function HeadingIcon({ icon }: { icon: Icon }) {
  if (icon === 'arrival' || icon === 'departure' || icon === 'clock' || icon === 'maintenance' || icon === 'edit') {
    return <StaffIcon name={icon} />;
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round"><path d={moduleIcons[icon]} /></svg>;
}

type HeadingProps = { icon: Icon; title: string; subtitle?: ReactNode };

export function DialogHeading({ icon, title, subtitle, steps, pending, dismiss, alert }: HeadingProps & {
  steps?: Steps; pending?: boolean; dismiss(): void; alert?: boolean;
}) {
  const Heading = alert ? AlertDialog.Heading : Modal.Heading;
  return (
    <div className={s.headingRow}>
      <div className={s.headingText}>
        <Heading><HeadingIcon icon={icon} />{title}</Heading>
        {subtitle && <p className={s.note}>{subtitle}</p>}
      </div>
      {steps && <span className={s.progress}>Step {steps.step + 1} of {steps.labels.length}</span>}
      <Button type="button" isIconOnly size="sm" variant="outline" aria-label="Close" isDisabled={pending} onPress={dismiss}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" /></svg>
      </Button>
    </div>
  );
}

export function Confirmation({ title, subtitle, icon, action, cancel = 'Cancel', danger, children, close, save, busy }: HeadingProps & DialogActions & {
  action: string; cancel?: string; busy?: boolean; danger?: boolean; children: ReactNode;
}) {
  const { form } = useDraft({});
  const pending = busy || form.pending;
  return (
    <AlertDialog.Backdrop isOpen className={s.backdrop} isDismissable={!pending} isKeyboardDismissDisabled={pending}
      onOpenChange={open => { if (!open && !pending) close(); }}>
      <AlertDialog.Container placement="center" className={s.compact}>
        <AlertDialog.Dialog className={s.confirm}>
          <AlertDialog.Header className={s.header}>
            <DialogHeading alert icon={icon} title={title} subtitle={subtitle} pending={pending} dismiss={close} />
          </AlertDialog.Header>
          <AlertDialog.Body className={s.body}>
            <div className={s.fields}>{children}</div>
            {form.error && <p role="alert" className={s.error}>{form.error}</p>}
          </AlertDialog.Body>
          <AlertDialog.Footer className={s.footer}>
            <Button autoFocus variant="outline" isDisabled={pending} onPress={close}>{cancel}</Button>
            <Button variant={danger ? 'danger' : 'primary'} isPending={pending} onPress={() => form.submit(save)}>{action}</Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}

export function DetailDialog({ title, subtitle, icon, close, children }: HeadingProps & { close(): void; children: ReactNode }) {
  return (
    <Modal.Backdrop isOpen className={s.backdrop} onOpenChange={open => { if (!open) close(); }}>
      <Modal.Container className={s.compact} placement="center" scroll="inside">
        <Modal.Dialog className={s.dialog + ' ' + s.detail}>
          <Modal.Header className={s.header}>
            <DialogHeading icon={icon} title={title} subtitle={subtitle} dismiss={close} />
          </Modal.Header>
          <Modal.Body className={s.body} tabIndex={0} aria-label={title}>{children}</Modal.Body>
          <Modal.Footer className={s.footer}><Button onPress={close}>Done</Button></Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export function StaffDialog({ icon, title, subtitle, form, close, save, action, disabled, steps, summary, children }: DialogActions & HeadingProps & {
  form: FormState; action: string; disabled?: boolean;
  steps?: Steps; summary?: ReactNode; children: ReactNode;
}) {
  const attachDialog = useDialogMotion();
  const body = useRef<HTMLDivElement>(null);
  const tabNavigation = useRef(false);
  const previous = useRef(steps?.step);
  useLayoutEffect(() => {
    if (previous.current !== steps?.step && !tabNavigation.current) body.current?.focus();
    tabNavigation.current = false;
    previous.current = steps?.step;
  }, [steps?.step]);
  const lastStep = steps ? steps.labels.length - 1 : 0;
  const final = !steps || steps.step === lastStep;
  function dismiss() {
    if (form.pending || form.discard) return;
    if (form.dirty) form.setDiscard(true);
    else close();
  }
  function navigate(index: number) {
    form.setError('');
    steps?.go(index);
  }
  function selectTab(index: number) {
    if (!steps || form.pending || index === steps.step) return;
    for (let i = steps.step; i < index; i++) {
      const error = steps.validate(i);
      if (error) {
        if (i !== steps.step) steps.go(i);
        form.setError(error);
        return;
      }
    }
    tabNavigation.current = true;
    navigate(index);
  }
  function advance() {
    if (form.pending || disabled) return;
    if (steps) {
      const check = final || steps.reviewing ? Array.from({ length: lastStep }, (_, i) => i) : [steps.step];
      for (const index of check) {
        const problem = steps.validate(index);
        if (problem) {
          if (index !== steps.step) steps.edit(index);
          form.setError(problem);
          return;
        }
      }
      if (!final) return navigate(steps.reviewing ? lastStep : steps.step + 1);
    }
    void form.submit(save);
  }
  return <>
    <Modal.Backdrop isOpen isDismissable={!form.pending} isKeyboardDismissDisabled={form.pending}
      onOpenChange={open => { if (!open) dismiss(); }} className={s.backdrop}>
      <Modal.Container placement="center" scroll="inside" className={steps ? s.wide : s.compact}>
        <Modal.Dialog className={s.dialog}>
          <Form ref={attachDialog} className={s.form} onSubmit={event => { event.preventDefault(); advance(); }}>
            <Modal.Header className={s.header}>
              <DialogHeading icon={icon} title={title} subtitle={subtitle} steps={steps} pending={form.pending} dismiss={dismiss} />
            </Modal.Header>
            {steps ? (
              <Tabs variant="secondary" className={s.workflow} selectedKey={steps.step} isDisabled={form.pending}
                keyboardActivation="manual" onSelectionChange={key => selectTab(Number(key))}>
                <Tabs.ListContainer className={s.navigation}>
                  <Tabs.List aria-label={title + ' steps'} className={tabs.list}>
                    {steps.labels.map((label, index) => (
                      <Tabs.Tab key={label} id={index} className={tabs.tab}>{label}</Tabs.Tab>
                    ))}
                  </Tabs.List>
                </Tabs.ListContainer>
                <Tabs.Panel id={steps.step} className={s.panel}>
                  <Modal.Body className={s.body} ref={body} tabIndex={-1} aria-label={steps.labels[steps.step]} key={steps.step}>
                    <div className={s.fields} inert={form.pending}>{children}</div>
                  </Modal.Body>
                </Tabs.Panel>
              </Tabs>
            ) : (
              <Modal.Body className={s.body}>
                <div className={s.fields} inert={form.pending}>{children}</div>
              </Modal.Body>
            )}
            {form.error && <p className={s.error} role="alert">{form.error}</p>}
            {summary}
            <Modal.Footer className={s.footer}>
              <Button type="button" variant="outline" isDisabled={form.pending} onPress={dismiss}>Cancel</Button>
              {steps && steps.step > 0 && (!steps.reviewing || final) && <Button type="button" variant="outline" isDisabled={form.pending} onPress={() => navigate(steps.step - 1)}>Back</Button>}
              <Button type="submit" isDisabled={disabled} isPending={form.pending}>
                {final ? action : steps.reviewing || steps.step === 2 ? 'Review' : 'Continue'}
              </Button>
            </Modal.Footer>
          </Form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
    {form.discard && <Confirmation icon="edit" title="Discard changes?" danger action="Discard changes" cancel="Keep editing"
      close={() => form.setDiscard(false)} save={async () => { close(); return undefined; }}>
      <p>Your unsaved changes will be lost.</p>
    </Confirmation>}
  </>;
}

export function Field({ label, value, set, type = 'text', validate, validationBehavior, ...props }: {
  label: string; value: string; set(value: string): void; validate?(value: string): string | undefined;
} & Pick<ComponentProps<typeof TextField>, 'validationBehavior'> & Pick<ComponentProps<typeof Input>, 'min' | 'max' | 'placeholder' | 'maxLength' | 'inputMode' | 'type'>) {
  return <TextField fullWidth value={value} onChange={set} type={type} validationBehavior={validationBehavior} validate={validate}>
    <Label>{label}</Label><Input {...props} /><FieldError />
  </TextField>;
}

export function Review({ sections, edit }: { sections: [string, ReactNode, boolean?][]; edit(index: number): void }) {
  return <div>{sections.map(([label, content, readOnly], i) => <section className={s.review} key={label}>
    <div className={s.row}><h3>{label}</h3>
      {!readOnly && <Button type="button" variant="outline" size="sm" aria-label={'Edit ' + label} onPress={() => edit(i)}>Edit</Button>}
    </div>
    <div>{content}</div>
  </section>)}</div>;
}
