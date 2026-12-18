/**
 * Site Menu block — editor.
 *
 * The block has no menu of its own to edit: the menu is the site's, managed on Pages › Site
 * structure. In the editor it shows the server render (a Navigation block built from the site
 * menu) and Navigation's display options: the overlay, submenus and layout.
 */

import { __ } from '@wordpress/i18n';
import { registerBlockType } from '@wordpress/blocks';
import { BlockControls, InspectorControls, JustifyContentControl, useBlockProps } from '@wordpress/block-editor';
import {
	Button,
	PanelBody,
	SelectControl,
	ToggleControl,
	ToolbarButton,
	__experimentalToggleGroupControl as ToggleGroupControl, // eslint-disable-line @wordpress/no-unsafe-wp-apis -- Navigation uses the same control.
	__experimentalToggleGroupControlOption as ToggleGroupControlOption, // eslint-disable-line @wordpress/no-unsafe-wp-apis -- as above.
} from '@wordpress/components';
import ServerSideRender from '@wordpress/server-side-render';
import { navigation as icon, pages } from '@wordpress/icons';

import metadata from '../../blocks/site-menu/block.json';

const CONFIG = window.adminRedesignSiteMenu ?? {};

const Edit = ({ attributes, setAttributes, name }) => {
	const { overlayMenu, submenuVisibility, showSubmenuIcon, hasIcon, icon: overlayIcon, orientation, justifyContent, flexWrap } = attributes;
	const blockProps = useBlockProps();

	return (
		<>
			<BlockControls group="block">
				<JustifyContentControl
					value={justifyContent}
					allowedControls={orientation === 'vertical' ? ['left', 'center', 'right'] : ['left', 'center', 'right', 'space-between']}
					onChange={(value) => setAttributes({ justifyContent: value })}
				/>
				{CONFIG.canManage && (
					<ToolbarButton icon={pages} href={CONFIG.manageUrl} target="_blank">
						{__('Edit site menu', 'admin-redesign-exploration')}
					</ToolbarButton>
				)}
			</BlockControls>
			<InspectorControls>
				<PanelBody title={__('Site menu', 'admin-redesign-exploration')}>
					<p className="components-base-control__help">
						{__('This block always shows the site menu. Its pages, links and order are managed on Pages › Site structure.', 'admin-redesign-exploration')}
					</p>
					{CONFIG.canManage && (
						<Button variant="secondary" href={CONFIG.manageUrl} target="_blank" __next40pxDefaultSize>
							{__('Edit site menu', 'admin-redesign-exploration')}
						</Button>
					)}
				</PanelBody>
				<PanelBody title={__('Display', 'admin-redesign-exploration')}>
					<ToggleGroupControl
						label={__('Overlay menu', 'admin-redesign-exploration')}
						help={__('Collapses the menu into a button that opens it as an overlay.', 'admin-redesign-exploration')}
						value={overlayMenu}
						onChange={(value) => setAttributes({ overlayMenu: value })}
						isBlock
						__next40pxDefaultSize
						__nextHasNoMarginBottom
					>
						<ToggleGroupControlOption value="mobile" label={__('Mobile', 'admin-redesign-exploration')} />
						<ToggleGroupControlOption value="always" label={__('Always', 'admin-redesign-exploration')} />
						<ToggleGroupControlOption value="never" label={__('Off', 'admin-redesign-exploration')} />
					</ToggleGroupControl>
					{overlayMenu !== 'never' && (
						<>
							<ToggleGroupControl
								label={__('Overlay icon', 'admin-redesign-exploration')}
								value={overlayIcon}
								onChange={(value) => setAttributes({ icon: value })}
								isBlock
								__next40pxDefaultSize
								__nextHasNoMarginBottom
							>
								<ToggleGroupControlOption value="handle" label={__('Two lines', 'admin-redesign-exploration')} />
								<ToggleGroupControlOption value="menu" label={__('Three lines', 'admin-redesign-exploration')} />
							</ToggleGroupControl>
							<ToggleControl
								label={__('Show icon button', 'admin-redesign-exploration')}
								help={__('Off shows the word “Menu” instead.', 'admin-redesign-exploration')}
								checked={hasIcon}
								onChange={(value) => setAttributes({ hasIcon: value })}
								__nextHasNoMarginBottom
							/>
						</>
					)}
					<SelectControl
						label={__('Submenus open', 'admin-redesign-exploration')}
						value={submenuVisibility}
						options={[
							{ value: 'hover', label: __('On hover', 'admin-redesign-exploration') },
							{ value: 'click', label: __('On click', 'admin-redesign-exploration') },
							{ value: 'always', label: __('Always', 'admin-redesign-exploration') },
						]}
						onChange={(value) => setAttributes({ submenuVisibility: value })}
						__next40pxDefaultSize
						__nextHasNoMarginBottom
					/>
					{submenuVisibility === 'hover' && (
						<ToggleControl
							label={__('Show submenu indicator', 'admin-redesign-exploration')}
							checked={showSubmenuIcon}
							onChange={(value) => setAttributes({ showSubmenuIcon: value })}
							__nextHasNoMarginBottom
						/>
					)}
				</PanelBody>
				<PanelBody title={__('Layout', 'admin-redesign-exploration')}>
					<ToggleGroupControl
						label={__('Orientation', 'admin-redesign-exploration')}
						value={orientation}
						onChange={(value) => setAttributes({ orientation: value })}
						isBlock
						__next40pxDefaultSize
						__nextHasNoMarginBottom
					>
						<ToggleGroupControlOption value="horizontal" label={__('Horizontal', 'admin-redesign-exploration')} />
						<ToggleGroupControlOption value="vertical" label={__('Vertical', 'admin-redesign-exploration')} />
					</ToggleGroupControl>
					<ToggleControl
						label={__('Allow to wrap to multiple lines', 'admin-redesign-exploration')}
						checked={flexWrap === 'wrap'}
						onChange={(value) => setAttributes({ flexWrap: value ? 'wrap' : 'nowrap' })}
						__nextHasNoMarginBottom
					/>
				</PanelBody>
			</InspectorControls>
			<div {...blockProps}>
				<ServerSideRender
					block={name}
					attributes={attributes}
					EmptyResponsePlaceholder={() => (
						<div className="components-placeholder">
							<p>{__('The site menu is empty. Add pages to it on Pages › Site structure.', 'admin-redesign-exploration')}</p>
						</div>
					)}
				/>
			</div>
		</>
	);
};

registerBlockType(metadata.name, { ...metadata, icon, edit: Edit, save: () => null });
