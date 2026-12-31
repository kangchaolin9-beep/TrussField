"""Solve joint equilibrium for bar forces, then use virtual work for nodal motion."""
from csv import DictReader
from math import fsum, hypot, isclose, pi
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def read(name):
    with (ROOT/name).open(encoding="utf-8", newline="") as fp:
        return list(DictReader(fp))


def close(x, y):
    assert isclose(float(x), float(y), rel_tol=2e-9, abs_tol=2e-8), (x, y)


def inverse(matrix):
    """Gauss-Jordan elimination with partial pivoting. Matrix is not symmetric."""
    n = len(matrix)
    a = [r[:] + [float(i == k) for k in range(n)] for i, r in enumerate(matrix)]
    for j in range(n):
        best = max(range(j, n), key=lambda i: abs(a[i][j]))
        a[best], a[j] = a[j], a[best]
        pivot = a[j][j]
        assert abs(pivot) > 1e-12
        a[j] = [v/pivot for v in a[j]]
        for i in range(n):
            if i != j:
                m = a[i][j]
                a[i] = [v-m*b for v, b in zip(a[i], a[j])]
    return [r[n:] for r in a]


def check():
    config, = read("parameters.csv")
    nodes, bars = read("nodes.csv"), read("members.csv")
    idx = {v["node"]: i for i, v in enumerate(nodes)}
    n = int(config["panels"])
    m = 2*len(nodes)
    assert m == len(bars)+3 and len(nodes) == 2*n
    eq = [[0.0]*m for _ in range(m)]
    factor = []
    E = 1000*float(config["E_GPa"])
    for j, bar in enumerate(bars):
        u, v = idx[bar["from"]], idx[bar["to"]]
        dx, dy = (float(nodes[v][k])-float(nodes[u][k]) for k in ("x_mm", "y_mm"))
        length = hypot(dx, dy)
        close(length, bar["length_mm"])
        # A positive axial force pulls both joints toward the member interior.
        for k, coord in enumerate([dx, dy]):
            eq[2*u+k][j] = coord/length
            eq[2*v+k][j] = -coord/length
        group = "chord" if bar["id"][0] in "UL" else "web"
        radius = float(config[group+"_OD_mm"])/2
        inner = radius-float(config[group+"_t_mm"])
        area = pi*(radius*radius-inner*inner)
        inertia = pi*(radius**4-inner**4)/4
        close(area, bar["A_mm2"])
        close(inertia, bar["I_mm4"])
        close(pi*pi*E*inertia/length**2, bar["euler_N"])
        factor.append(length/(E*area))
    eq[2*idx["B0"]][-3] = eq[2*idx["B0"]+1][-2] = eq[2*idx[f"B{n}"]+1][-1] = 1.0
    inv = inverse(eq)
    roof = [idx["B0"]]+[idx[f"T{i}"] for i in range(1, n)]+[idx[f"B{n}"]]
    width = 1000*float(config["span_m"])/n
    loads = [0.0]*m
    for i, j in enumerate(roof):
        left = config["left_kPa"] if i <= n/2 else config["right_kPa"]
        right = config["right_kPa"] if i >= n/2 else config["left_kPa"]
        half = width*float(config["spacing_m"])/2
        loads[2*j+1] = -half*((float(left) if i else 0)+(float(right) if i < n else 0))
    at = int(config["top_position"])
    P = 1000*float(config["point_kN"])
    loads[2*roof[at]+1] -= P
    forces = [-fsum(a*b for a, b in zip(row, loads)) for row in inv]
    for j, bar in enumerate(bars):
        close(forces[j], bar["force_N"])
        close(forces[j]*factor[j], bar["delta_mm"])
        close(forces[j]/float(bar["A_mm2"]), bar["stress_MPa"])
        if forces[j] < -1e-6:
            close(-forces[j]/float(bar["euler_N"]), bar["compression_ratio"])
        else:
            assert not bar["compression_ratio"]
    close(forces[-3], nodes[0]["Rx_N"])
    close(forces[-2], nodes[0]["Ry_N"])
    close(forces[-1], nodes[idx[f"B{n}"]]["Ry_N"])
    for i, node in enumerate(nodes):
        close(loads[2*i+1], node["load_y_N"])
        for j, key in enumerate(["ux_mm", "uy_mm"]):
            # Unit external force along the positive coordinate direction.
            u = -fsum(inv[b][2*i+j]*forces[b]*factor[b] for b in range(len(bars)))
            close(u, node[key])
    influences = read("influence.csv")
    assert len(influences) == len(bars)*(n+1)
    numbers = {b["id"]: k for k, b in enumerate(bars)}
    for row in influences:
        j = numbers[row["member"]]
        pos = int(row["top_position"])
        k = inv[j][2*roof[pos]+1]
        background = forces[j]-P*inv[j][2*roof[at]+1]
        close(row["force_per_downward_unit"], k)
        close(row["roof_only_N"], background)
        close(row["total_at_position_N"], background+P*k)
    print(f"Joint equilibrium and virtual work verified {len(bars)} bars, {m} displacement components and {len(influences)} influence values.")


if __name__ == "__main__":
    check()
