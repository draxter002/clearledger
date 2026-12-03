WITH RECURSIVE ownership_tree AS (
  SELECT
    owner.id,
    owner.business_id,
    owner.name,
    owner.parent_owner_id,
    owner.ownership_pct::double precision AS ownership_pct,
    owner.ownership_pct::double precision AS effective_ownership_pct,
    1 AS depth,
    ARRAY[owner.id] AS path
  FROM owners AS owner
  WHERE owner.business_id = {{businessId}}::uuid
    AND owner.parent_owner_id IS NULL

  UNION ALL

  SELECT
    child.id,
    child.business_id,
    child.name,
    child.parent_owner_id,
    child.ownership_pct::double precision AS ownership_pct,
    parent.effective_ownership_pct * child.ownership_pct::double precision / 100
      AS effective_ownership_pct,
    parent.depth + 1 AS depth,
    parent.path || child.id AS path
  FROM owners AS child
  INNER JOIN ownership_tree AS parent
    ON child.parent_owner_id = parent.id
   AND child.business_id = parent.business_id
  WHERE NOT child.id = ANY(parent.path)
)
SELECT
  id::text AS "id",
  business_id::text AS "businessId",
  name,
  parent_owner_id::text AS "parentOwnerId",
  ownership_pct AS "ownershipPct",
  effective_ownership_pct AS "effectiveOwnershipPct",
  depth,
  path::text AS "path"
FROM ownership_tree
ORDER BY path, depth, name;
