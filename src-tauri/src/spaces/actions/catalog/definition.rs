use knovum_ai::contracts::{ExecutionCapability, RoutingPurpose};

use super::super::{
    ParameterSchemaFactory, SpaceActionCategory, SpaceActionDefinition, SpaceActionExecutionMode,
    SpaceActionImpact, SpaceActionInputConsistency, SpaceActionInputRole,
    SpaceActionOutputContract, SpaceActionScope, SpaceActionTier,
};

struct ActionBinding {
    capability: Option<ExecutionCapability>,
    purpose: Option<RoutingPurpose>,
}

pub(super) const fn canvas_image_action(
    action_id: &'static str,
    parameters_schema: ParameterSchemaFactory,
) -> SpaceActionDefinition {
    durable_action(
        action_id,
        SpaceActionCategory::ImageEditing,
        SpaceActionTier::CanvasOnly,
        None,
        &[SpaceActionInputRole::Image],
        parameters_schema,
        SpaceActionOutputContract::Image,
    )
}

pub(super) const fn durable_action(
    action_id: &'static str,
    category: SpaceActionCategory,
    tier: SpaceActionTier,
    ai_binding: Option<(ExecutionCapability, RoutingPurpose)>,
    input_roles: &'static [SpaceActionInputRole],
    parameters_schema: ParameterSchemaFactory,
    output_contract: SpaceActionOutputContract,
) -> SpaceActionDefinition {
    let (capability, purpose) = match ai_binding {
        Some((capability, purpose)) => (Some(capability), Some(purpose)),
        None => (None, None),
    };
    definition(
        action_id,
        category,
        SpaceActionImpact::CreatesResource,
        SpaceActionExecutionMode::Durable,
        SpaceActionScope::SingleSpace,
        tier,
        ActionBinding {
            capability,
            purpose,
        },
        input_roles,
        parameters_schema,
        output_contract,
    )
}

pub(super) const fn query_action(
    action_id: &'static str,
    category: SpaceActionCategory,
    tier: SpaceActionTier,
    parameters_schema: ParameterSchemaFactory,
    output_contract: SpaceActionOutputContract,
) -> SpaceActionDefinition {
    definition(
        action_id,
        category,
        SpaceActionImpact::ReadOnly,
        SpaceActionExecutionMode::Immediate,
        SpaceActionScope::SingleSpace,
        tier,
        ActionBinding {
            capability: None,
            purpose: None,
        },
        &[],
        parameters_schema,
        output_contract,
    )
}

pub(super) const fn immediate_create_action(
    action_id: &'static str,
    category: SpaceActionCategory,
    tier: SpaceActionTier,
    parameters_schema: ParameterSchemaFactory,
    output_contract: SpaceActionOutputContract,
) -> SpaceActionDefinition {
    definition(
        action_id,
        category,
        SpaceActionImpact::CreatesResource,
        SpaceActionExecutionMode::Immediate,
        SpaceActionScope::SingleSpace,
        tier,
        ActionBinding {
            capability: None,
            purpose: None,
        },
        &[],
        parameters_schema,
        output_contract,
    )
}

pub(super) const fn immediate_mutation_action(
    action_id: &'static str,
    category: SpaceActionCategory,
    parameters_schema: ParameterSchemaFactory,
    output_contract: SpaceActionOutputContract,
) -> SpaceActionDefinition {
    definition(
        action_id,
        category,
        SpaceActionImpact::MutatesResource,
        SpaceActionExecutionMode::Immediate,
        SpaceActionScope::SingleSpace,
        SpaceActionTier::OnDemand,
        ActionBinding {
            capability: None,
            purpose: None,
        },
        &[],
        parameters_schema,
        output_contract,
    )
}

pub(super) const fn immediate_delete_action(
    action_id: &'static str,
    category: SpaceActionCategory,
    parameters_schema: ParameterSchemaFactory,
    output_contract: SpaceActionOutputContract,
) -> SpaceActionDefinition {
    definition(
        action_id,
        category,
        SpaceActionImpact::DeletesResource,
        SpaceActionExecutionMode::Immediate,
        SpaceActionScope::SingleSpace,
        SpaceActionTier::OnDemand,
        ActionBinding {
            capability: None,
            purpose: None,
        },
        &[],
        parameters_schema,
        output_contract,
    )
}

pub(super) const fn cross_space(mut definition: SpaceActionDefinition) -> SpaceActionDefinition {
    definition.scope = SpaceActionScope::CrossSpace;
    definition
}

#[allow(clippy::too_many_arguments)]
const fn definition(
    action_id: &'static str,
    category: SpaceActionCategory,
    impact: SpaceActionImpact,
    execution_mode: SpaceActionExecutionMode,
    scope: SpaceActionScope,
    tier: SpaceActionTier,
    binding: ActionBinding,
    input_roles: &'static [SpaceActionInputRole],
    parameters_schema: ParameterSchemaFactory,
    output_contract: SpaceActionOutputContract,
) -> SpaceActionDefinition {
    SpaceActionDefinition {
        id: action_id,
        version: 1,
        category,
        impact,
        execution_mode,
        scope,
        tier,
        input_consistency: SpaceActionInputConsistency::PinnedRevision,
        execution_capability: binding.capability,
        routing_purpose: binding.purpose,
        input_roles,
        min_inputs: if input_roles.is_empty() { 0 } else { 1 },
        collection_input: None,
        parameters_schema,
        output_contract,
    }
}
