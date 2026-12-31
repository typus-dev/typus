/**
 * UI Adapter for SML
 *
 * Registers UI-related operations under ui.*
 * Provides form definitions, component metadata, and menu structures.
 */

import { SML } from '@typus-core/shared/sml';
import { Logger } from '../../core/logger/Logger.js';

const logger = new Logger();
const OWNER = 'core:ui';

/**
 * Register UI operations in SML.
 */
export async function registerUiOperations(): Promise<void> {
  logger.debug('[SML:UiAdapter] Registering UI operations');

  let registeredCount = 0;

  // ==========================================================================
  // Menu Operations
  // ==========================================================================

  // ui.menu.list - List menus
  SML.register('ui.menu.list', {
    handler: async (params, ctx) => {
      // THIS OPERATION CANNOT BE ANSWERED, AND IT USED TO PRETEND OTHERWISE.
      //
      // It queried prisma.cmsMenu and prisma.cmsMenuItem. There are no such models: menus in
      // this engine are generated from *.menu.ts files at build time (see the menu generator and
      // auto-menu.private.ts), not stored as rows. `prisma.cmsMenu` is undefined, so the call
      // threw a TypeError - straight into a `catch` that returned an EMPTY LIST with a comment
      // saying "table might not exist".
      //
      // So the registry advertised this to agents and it answered, every time, that the
      // application has no menus. An agent has no way to tell that apart from an application
      // that genuinely has none. Refusing is the only honest answer available until somebody
      // decides where menus should be read from; the decision is a product one, not a fix.
      throw new Error(
        'ui.menu.* is not implemented: menus are generated from *.menu.ts files, not stored in the database, and the cmsMenu model this was written against does not exist'
      );
    },
    schema: {
      description: 'List available menus',
      params: {
        location: { type: 'string', description: 'Filter by location: header, sidebar, footer' }
      },
      returns: {
        type: 'MenuList',
        fields: {
          items: { type: 'Menu[]' },
          total: { type: 'number' }
        }
      }
    }
  }, { owner: OWNER, visibility: 'public' });
  registeredCount++;

  // ui.menu.items - Get menu items
  SML.register('ui.menu.items', {
    handler: async (params, ctx) => {
      // THIS OPERATION CANNOT BE ANSWERED, AND IT USED TO PRETEND OTHERWISE.
      //
      // It queried prisma.cmsMenu and prisma.cmsMenuItem. There are no such models: menus in
      // this engine are generated from *.menu.ts files at build time (see the menu generator and
      // auto-menu.private.ts), not stored as rows. `prisma.cmsMenu` is undefined, so the call
      // threw a TypeError - straight into a `catch` that returned an EMPTY LIST with a comment
      // saying "table might not exist".
      //
      // So the registry advertised this to agents and it answered, every time, that the
      // application has no menus. An agent has no way to tell that apart from an application
      // that genuinely has none. Refusing is the only honest answer available until somebody
      // decides where menus should be read from; the decision is a product one, not a fix.
      throw new Error(
        'ui.menu.* is not implemented: menus are generated from *.menu.ts files, not stored in the database, and the cmsMenu model this was written against does not exist'
      );
    },
    schema: {
      description: 'Get menu items as tree',
      params: {
        menuId: { type: 'number', description: 'Menu ID' },
        menuSlug: { type: 'string', description: 'Menu slug' }
      },
      returns: {
        type: 'MenuItems',
        fields: {
          found: { type: 'boolean', required: true },
          menuId: { type: 'number' },
          items: { type: 'MenuItem[]' }
        }
      }
    }
  }, { owner: OWNER, visibility: 'public' });
  registeredCount++;

  // ==========================================================================
  // Form Schema Operations
  // ==========================================================================

  // ui.form.schema - Get form schema for a model
  SML.register('ui.form.schema', {
    handler: async (params, ctx) => {
      const prisma = global.prisma;
      if (!prisma) throw new Error('Database not available');

      if (!params.model) {
        throw new Error('Model name is required');
      }

      // Get SML operation schema for the model
      const createPath = `actions.${params.model}.create`;
      const opInfo = SML.describe(createPath);

      if (!opInfo) {
        // Try data.models path
        const modelPath = `data.models.${params.model}.create`;
        const modelInfo = SML.describe(modelPath);

        if (!modelInfo) {
          return { found: false, model: params.model };
        }

        return {
          found: true,
          model: params.model,
          // OperationSchema IS the schema; there is no nested `.schema` on it.
          fields: modelInfo.params || {},
          source: 'data.models'
        };
      }

      return {
        found: true,
        model: params.model,
        fields: opInfo.params || {},
        source: 'actions'
      };
    },
    schema: {
      description: 'Get form field schema for a model',
      params: {
        model: { type: 'string', required: true, description: 'Model name (e.g., compass.item, project.task)' }
      },
      returns: {
        type: 'FormSchema',
        fields: {
          found: { type: 'boolean', required: true },
          model: { type: 'string' },
          fields: { type: 'object' },
          source: { type: 'string' }
        }
      }
    }
  }, { owner: OWNER, visibility: 'public' });
  registeredCount++;

  // ==========================================================================
  // Dynamic Routes
  // ==========================================================================

  // ui.routes.list - List dynamic routes
  SML.register('ui.routes.list', {
    handler: async (params, ctx) => {
      const prisma = global.prisma;
      if (!prisma) throw new Error('Database not available');

      try {
        const routes = await prisma.systemDynamicRoute.findMany({
          // No `type` filter or column: SystemDynamicRoute has no such field, and Prisma
          // refuses a query naming one. Whatever the caller means by type lives in meta, which is
          // returned below for them to read.
          where: {},
          orderBy: { path: 'asc' },
          select: {
            id: true,
            path: true,
            meta: true,
            // `handler` and `config` are not columns on SystemDynamicRoute; a route carries a
            // component name and its meta, which are what these were reaching for.
            component: true,
            isActive: true
          }
        });

        return {
          items: routes.filter(r => r.isActive),
          total: routes.length
        };
      } catch {
        return { items: [], total: 0 };
      }
    },
    schema: {
      description: 'List dynamic routes',
      params: {
        type: { type: 'string', description: 'Filter by type: page, api, redirect' }
      },
      returns: {
        type: 'RouteList',
        fields: {
          items: { type: 'Route[]' },
          total: { type: 'number' }
        }
      }
    }
  }, { owner: OWNER, visibility: 'public' });
  registeredCount++;

  // ==========================================================================
  // Theme/Styling
  // ==========================================================================

  // ui.theme.current - Get current theme settings
  SML.register('ui.theme.current', {
    handler: async (params, ctx) => {
      const prisma = global.prisma;
      if (!prisma) throw new Error('Database not available');

      // Get theme-related configs
      const themeConfigs = await prisma.systemConfig.findMany({
        where: {
          category: 'theme'
        }
      });

      const theme: Record<string, any> = {};
      for (const config of themeConfigs) {
        const key = config.key.replace('theme.', '');
        theme[key] = config.value;
      }

      return {
        name: theme.name || 'default',
        mode: theme.mode || 'light',
        primaryColor: theme.primaryColor || '#3b82f6',
        settings: theme
      };
    },
    schema: {
      description: 'Get current theme settings',
      returns: {
        type: 'Theme',
        fields: {
          name: { type: 'string' },
          mode: { type: 'string' },
          primaryColor: { type: 'string' },
          settings: { type: 'object' }
        }
      }
    }
  }, { owner: OWNER, visibility: 'public' });
  registeredCount++;

  // ==========================================================================
  // Component Registry
  // ==========================================================================

  // ui.components.list - List available UI components
  SML.register('ui.components.list', {
    handler: async (params, ctx) => {
      // Static list of available components
      const components = [
        { name: 'DataTable', category: 'display', description: 'Table with sorting, filtering, pagination' },
        { name: 'Form', category: 'input', description: 'Dynamic form builder' },
        { name: 'Card', category: 'display', description: 'Content card container' },
        { name: 'Modal', category: 'overlay', description: 'Modal dialog' },
        { name: 'Tabs', category: 'navigation', description: 'Tab navigation' },
        { name: 'Tree', category: 'display', description: 'Hierarchical tree view' },
        { name: 'Calendar', category: 'input', description: 'Date/time picker' },
        { name: 'Chart', category: 'display', description: 'Data visualization charts' },
        { name: 'KanbanBoard', category: 'display', description: 'Kanban task board' },
        { name: 'Timeline', category: 'display', description: 'Timeline/activity feed' }
      ];

      const filtered = params.category
        ? components.filter(c => c.category === params.category)
        : components;

      return { items: filtered, total: filtered.length };
    },
    schema: {
      description: 'List available UI components',
      params: {
        category: { type: 'string', description: 'Filter by category: display, input, navigation, overlay' }
      },
      returns: {
        type: 'ComponentList',
        fields: {
          items: { type: 'Component[]' },
          total: { type: 'number' }
        }
      }
    }
  }, { owner: OWNER, visibility: 'public' });
  registeredCount++;

  logger.info(`[SML:UiAdapter] Registered ${registeredCount} UI operations`);
}
