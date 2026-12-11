/**
 * The fields and actions WordPress registers for an entity (WordPress 7.2+).
 *
 * Core's entity fields and actions registries are split in two: the server declares the plain
 * data of each field and action (`/wp/v2/entity-fields`, `/wp/v2/entity-actions`), and script
 * modules registered along with them supply the JavaScript parts (`render`, `Edit`, `callback`,
 * `RenderModal`, `isEligible`…), keyed by id in their default export. This merges the two the way
 * core's own loader does, through the public REST routes: every module named for the entity is
 * imported (core puts them in the import map as dynamic dependencies of `wp-editor`, which every
 * list page loads), and its parts are spread over the definitions they name.
 *
 * Registered fields and actions come from core, from this plugin (`CoreEntityFields`), and from
 * any other plugin, so a field or action registered for a post type shows up on its list with no
 * code here.
 */

import apiFetch from '@wordpress/api-fetch';
import { useEffect, useState } from '@wordpress/element';
import { addQueryArgs } from '@wordpress/url';

const cache = new Map();

/**
 * Import a script module by id. The id is resolved through WordPress's import map.
 *
 * @param {string} id Script module id.
 * @returns {Promise<object>} The module.
 */
const importModule = (id) => import(/* @vite-ignore */ id);

/**
 * Spread each module's parts over the definitions it names.
 *
 * @param {object[]} definitions The definitions from the server.
 * @param {object[]} modules     `[{ id, fields|actions: [ids] }]`.
 * @param {string}   key         `fields` or `actions`.
 * @returns {Promise<object[]>} The resolved definitions.
 */
async function resolve(definitions = [], modules = [], key) {
	const results = await Promise.allSettled(modules.map(({ id }) => importModule(id)));
	const parts = new Map();

	results.forEach((result, index) => {
		const { id: moduleId, [key]: ids = [] } = modules[index];

		if (result.status === 'rejected') {
			// eslint-disable-next-line no-console
			console.warn(`Could not load the script module ${moduleId}.`, result.reason);
			return;
		}

		const exported = result.value?.default ?? {};

		ids.forEach((id) => {
			if (exported[id]) {
				parts.set(id, { ...parts.get(id), ...exported[id] });
			}
		});
	});

	return definitions.map((definition) => ({ ...definition, ...parts.get(definition.id) }));
}

/**
 * Load and resolve an entity's fields and actions, once per page.
 *
 * @param {string} kind Entity kind, e.g. `postType`.
 * @param {string} name Entity name, e.g. `post`.
 * @returns {Promise<{fields: object[], actions: object[]}>} The resolved config.
 */
export function loadEntityConfig(kind, name) {
	const key = `${kind}/${name}`;

	if (!cache.has(key)) {
		const request = (route) => apiFetch({ path: addQueryArgs(route, { kind, name }) });

		cache.set(
			key,
			Promise.all([request('/wp/v2/entity-fields'), request('/wp/v2/entity-actions')]).then(
				async ([fieldsConfig, actionsConfig]) => ({
					fields: await resolve(fieldsConfig?.fields, fieldsConfig?.script_modules, 'fields'),
					// An action needs its JavaScript to run; one whose module did not load is left out.
					actions: (
						await resolve(actionsConfig?.actions, actionsConfig?.script_modules, 'actions')
					).filter((action) => action.callback || action.RenderModal),
				}),
			),
		);
	}

	return cache.get(key);
}

/**
 * An entity's registered fields and actions.
 *
 * @param {string} kind Entity kind.
 * @param {string} name Entity name.
 * @returns {{fields: object[], actions: object[], isLoading: boolean, error: string}} Config.
 */
export default function useEntityConfig(kind, name) {
	const [state, setState] = useState({ fields: [], actions: [], isLoading: true, error: '' });

	useEffect(() => {
		let active = true;

		loadEntityConfig(kind, name)
			.then(({ fields, actions }) => {
				if (active) {
					setState({ fields, actions, isLoading: false, error: '' });
				}
			})
			.catch((failure) => {
				if (active) {
					setState({
						fields: [],
						actions: [],
						isLoading: false,
						error: failure?.message ?? '',
					});
				}
			});

		return () => {
			active = false;
		};
	}, [kind, name]);

	return state;
}
