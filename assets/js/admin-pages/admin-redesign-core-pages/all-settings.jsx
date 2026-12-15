/**
 * All Settings (`options.php`): core's form of every option, moved into the page.
 *
 * The rows, names, nonce and the read-only serialized options are core's; the page adds a
 * search over the option names and values, and the save bar that submits core's form.
 */

import { __, _n, sprintf } from '@wordpress/i18n';
import { useEffect, useMemo, useState } from '@wordpress/element';
import { SearchControl } from '@wordpress/components';

import AdminPageLayout from '../../admin-shared/AdminPageLayout';
import { AdoptedNotices, ClassicViewLink, SaveBar } from '../../admin-shared/core-settings';
import { useAdopt, useCoreMarkup } from './adopt';

/**
 * @param {object} props        Props.
 * @param {object} props.config The screen's config.
 * @returns {object} The screen.
 */
export default function AllSettings({ config }) {
	const form = useCoreMarkup('form#all-options');
	const ref = useAdopt(form);
	const [search, setSearch] = useState('');
	const [isDirty, setIsDirty] = useState(false);
	const [isSaving, setIsSaving] = useState(false);

	const rows = useMemo(() => Array.from(form?.querySelectorAll('table.form-table tr') ?? []), [form]);

	useEffect(() => {
		if (!form) {
			return undefined;
		}

		const onChange = () => setIsDirty(true);
		form.addEventListener('input', onChange);
		form.addEventListener('change', onChange);

		return () => {
			form.removeEventListener('input', onChange);
			form.removeEventListener('change', onChange);
		};
	}, [form]);

	const term = search.trim().toLowerCase();
	const matches = useMemo(
		() =>
			rows.map((row) => {
				const field = row.querySelector('input, textarea, select');
				const haystack = `${row.querySelector('th')?.textContent ?? ''} ${field?.value ?? ''}`.toLowerCase();

				return !term || haystack.includes(term);
			}),
		[rows, term],
	);
	const shown = matches.filter(Boolean).length;

	useEffect(() => {
		rows.forEach((row, index) => {
			row.hidden = !matches[index];
		});
	}, [rows, matches]);

	const onSave = () => {
		if (!form) {
			return;
		}

		setIsSaving(true);
		// Core's own submit button, so `options.php` sees the same request its screen sends.
		const submit = form.querySelector('[type="submit"][name="Update"]');

		if (submit) {
			form.requestSubmit(submit);
		} else {
			form.submit();
		}
	};

	return (
		<AdminPageLayout
			title={config.title}
			subtitle={
				rows.length > 0 &&
				sprintf(
					/* translators: %d: number of options. */
					_n('%d option', '%d options', rows.length, 'admin-redesign-exploration'),
					rows.length,
				)
			}
			actions={<ClassicViewLink url={config.classicUrl} />}
			footer={<SaveBar isDirty={isDirty} isSaving={isSaving} onSave={onSave} />}
		>
			<div className="admin-redesign-core-page admin-redesign-all-settings">
				<AdoptedNotices />
				<SearchControl
					__nextHasNoMarginBottom
					className="admin-redesign-all-settings__search"
					label={__('Search options', 'admin-redesign-exploration')}
					placeholder={__('Search option names and values', 'admin-redesign-exploration')}
					value={search}
					onChange={setSearch}
				/>
				{term && shown === 0 && (
					<p className="admin-redesign-all-settings__empty">{__('No options match your search.', 'admin-redesign-exploration')}</p>
				)}
				<div ref={ref} className="admin-redesign-all-settings__form" />
			</div>
		</AdminPageLayout>
	);
}
